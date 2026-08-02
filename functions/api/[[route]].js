// AntiScrape — protect contact details from scrapers behind a CAPTCHA.
// Copyright (C) 2026 Elandio
//
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file for the full text.

// ============================================================================
// CONFIGURATION
// ============================================================================

const ID_LENGTH = 10;
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
// Accepts legacy 6-character IDs as well as current 10-character IDs.
const ID_PATTERN = /^[A-Za-z0-9]{4,32}$/;
const KEY_ID_PATTERN = /^[A-Za-z0-9]{1,16}$/;

const MAX_BODY_BYTES = 8 * 1024;
const MAX_CAPTCHA_TOKEN_LENGTH = 4096;
const MAX_TTL_DAYS = 3650;

const RATE_LIMITS = {
    create: { max: 20, windowMs: 60000 },
    decrypt: { max: 10, windowMs: 60000 },
    delete: { max: 10, windowMs: 60000 }
};

// Probability of opportunistically pruning expired rows on any given request.
const PRUNE_PROBABILITY = 0.02;

// ============================================================================
// ERRORS
// ============================================================================

/** A client mistake. The message is safe to return to the caller. */
class ValidationError extends Error { }

/** A deployment/configuration problem. Logged in full, never returned. */
class ConfigError extends Error { }

/** Caller exceeded a rate limit window. */
class RateLimitError extends Error {
    constructor(retryAfter) {
        super('Rate limit exceeded');
        this.retryAfter = retryAfter;
    }
}

// ============================================================================
// ENCRYPTION
// ============================================================================
//
// Ciphertext format: `<keyId>.<base64url(iv || ciphertext)>`
//
// The key ID prefix lets the encryption key be rotated without invalidating
// existing links: keep the old key available as ENCRYPTION_KEY_<oldId> and set
// the new one as ENCRYPTION_KEY with a bumped ENCRYPTION_KEY_ID.
//
// Blobs written before key IDs existed have no prefix and are decrypted with
// ENCRYPTION_KEY_LEGACY, falling back to ENCRYPTION_KEY.

const keyCache = new Map();

function getCurrentKeyId(env) {
    const id = env.ENCRYPTION_KEY_ID || '1';
    if (!KEY_ID_PATTERN.test(id)) {
        throw new ConfigError('ENCRYPTION_KEY_ID must be 1-16 alphanumeric characters');
    }
    return id;
}

function getKeyMaterial(env, keyId) {
    if (keyId === null) {
        return env.ENCRYPTION_KEY_LEGACY || env.ENCRYPTION_KEY;
    }
    if (keyId === getCurrentKeyId(env)) {
        return env.ENCRYPTION_KEY;
    }
    return env[`ENCRYPTION_KEY_${keyId}`];
}

async function importEncryptionKey(material, label) {
    if (!material) {
        throw new ConfigError(`Encryption key not configured: ${label}`);
    }

    const cached = keyCache.get(material);
    if (cached) return cached;

    let keyBytes;
    try {
        const binary = atob(material.trim());
        keyBytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            keyBytes[i] = binary.charCodeAt(i);
        }
    } catch (_) {
        throw new ConfigError(`Encryption key ${label} is not valid base64`);
    }

    if (keyBytes.length !== 32) {
        throw new ConfigError(
            `Encryption key ${label} must decode to 32 bytes (got ${keyBytes.length})`
        );
    }

    const key = await crypto.subtle.importKey(
        'raw',
        keyBytes,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );

    keyCache.set(material, key);
    return key;
}

async function encryptData(value, env) {
    const keyId = getCurrentKeyId(env);
    const key = await importEncryptionKey(getKeyMaterial(env, keyId), 'ENCRYPTION_KEY');

    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        new TextEncoder().encode(value)
    );

    const combined = new Uint8Array(iv.length + encrypted.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(encrypted), iv.length);

    return `${keyId}.${bytesToBase64Url(combined)}`;
}

async function decryptData(blob, env) {
    const separator = blob.indexOf('.');
    const keyId = separator > 0 ? blob.slice(0, separator) : null;
    const payload = separator > 0 ? blob.slice(separator + 1) : blob;

    if (keyId !== null && !KEY_ID_PATTERN.test(keyId)) {
        throw new Error('Malformed ciphertext key ID');
    }

    const label = keyId === null ? 'ENCRYPTION_KEY_LEGACY' : `key ID "${keyId}"`;
    const key = await importEncryptionKey(getKeyMaterial(env, keyId), label);

    const bytes = base64UrlToBytes(payload);
    if (bytes.length <= 12) {
        throw new Error('Malformed ciphertext');
    }

    const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, 12) },
        key,
        bytes.slice(12)
    );

    return new TextDecoder().decode(decrypted);
}

function bytesToBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary)
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
}

function base64UrlToBytes(value) {
    let base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) base64 += '=';

    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

async function sha256Hex(value) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
}

// ============================================================================
// RANDOM IDENTIFIERS
// ============================================================================

/**
 * Generate a random ID using the platform CSPRNG.
 *
 * Rejection sampling keeps the alphabet uniform: 256 is not a multiple of 62,
 * so bytes at or above the largest multiple (248) are discarded rather than
 * folded back with a modulo, which would bias the first six characters.
 */
function generateShortId(length = ID_LENGTH) {
    const limit = 256 - (256 % ID_ALPHABET.length);
    const buffer = new Uint8Array(length * 2);
    let result = '';

    while (result.length < length) {
        crypto.getRandomValues(buffer);
        for (let i = 0; i < buffer.length && result.length < length; i++) {
            if (buffer[i] < limit) {
                result += ID_ALPHABET[buffer[i] % ID_ALPHABET.length];
            }
        }
    }

    return result;
}

function generateDeleteToken() {
    return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

// ============================================================================
// CAPTCHA VERIFICATION
// ============================================================================

/**
 * Verify a Turnstile token.
 *
 * Fails closed: a missing TURNSTILE_SECRET_KEY is a configuration error, not a
 * reason to let the request through. Local development opts out explicitly via
 * ALLOW_INSECURE_NO_CAPTCHA.
 */
async function verifyCaptcha(token, env, ip) {
    if (!env.TURNSTILE_SECRET_KEY) {
        if (env.ALLOW_INSECURE_NO_CAPTCHA === 'true') {
            console.warn(
                'CAPTCHA verification skipped: ALLOW_INSECURE_NO_CAPTCHA is enabled. ' +
                'This must never be set in production.'
            );
            return true;
        }
        throw new ConfigError('TURNSTILE_SECRET_KEY is not configured');
    }

    if (!token || typeof token !== 'string' || token.length > MAX_CAPTCHA_TOKEN_LENGTH) {
        return false;
    }

    const body = new FormData();
    body.append('secret', env.TURNSTILE_SECRET_KEY);
    body.append('response', token);
    if (ip && ip !== 'unknown') body.append('remoteip', ip);

    let data;
    try {
        const response = await fetch(
            'https://challenges.cloudflare.com/turnstile/v0/siteverify',
            { method: 'POST', body }
        );
        data = await response.json();
    } catch (error) {
        console.error('CAPTCHA verification request failed:', error);
        return false;
    }

    if (!data.success) {
        console.warn('CAPTCHA verification rejected:', {
            'error-codes': data['error-codes'],
            hostname: data.hostname
        });
        return false;
    }

    // Defence in depth: reject tokens minted for a different hostname.
    const expected = env.TURNSTILE_EXPECTED_HOSTNAME;
    if (expected && data.hostname && data.hostname !== expected) {
        console.warn(`CAPTCHA hostname mismatch: got ${data.hostname}, expected ${expected}`);
        return false;
    }

    return true;
}

// ============================================================================
// VALIDATION
// ============================================================================

function sanitizePhone(phone) {
    return phone.replace(/\D/g, '');
}

function validateEmail(email) {
    if (!email || typeof email !== 'string') return false;
    if (email.length > 254) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePhone(phone) {
    if (!phone || typeof phone !== 'string') return false;
    // E.164 allows at most 15 digits; 7 is the shortest realistic subscriber number.
    return phone.length >= 7 && phone.length <= 15;
}

function assertValidType(type) {
    if (!['email', 'phone', 'whatsapp', 'telegram'].includes(type)) {
        throw new ValidationError('Invalid type');
    }
}

function parseTtlDays(input, env) {
    if (input === undefined || input === null || input === '') {
        const fallback = Number(env.DEFAULT_TTL_DAYS);
        return Number.isFinite(fallback) && fallback > 0 ? Math.min(fallback, MAX_TTL_DAYS) : null;
    }

    const days = Number(input);
    if (!Number.isFinite(days) || days <= 0 || days > MAX_TTL_DAYS) {
        throw new ValidationError('Invalid ttlDays');
    }
    return days;
}

// ============================================================================
// RATE LIMITING
// ============================================================================

/**
 * Fixed-window rate limiter backed by D1.
 *
 * An in-memory counter is useless here: Workers isolates are per-colo and
 * short-lived, so each one would hand out a fresh budget. D1 is the only shared
 * state this project already has.
 *
 * Cloudflare WAF rate limiting rules are still the recommended outer layer —
 * they reject abuse before it reaches the Function at all. See
 * CLOUDFLARE_HARDENING.md.
 */
async function enforceRateLimit(db, scope, ip) {
    const { max, windowMs } = RATE_LIMITS[scope];
    const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
    const key = `${scope}:${ip}:${windowStart}`;
    const expiresAt = Math.floor((windowStart + windowMs) / 1000);

    const row = await db.prepare(
        `INSERT INTO rate_limits (key, count, expires_at) VALUES (?1, 1, ?2)
         ON CONFLICT(key) DO UPDATE SET count = count + 1
         RETURNING count`
    ).bind(key, expiresAt).first();

    const count = row && typeof row.count === 'number' ? row.count : 1;
    if (count > max) {
        const retryAfter = Math.max(1, Math.ceil((windowStart + windowMs - Date.now()) / 1000));
        throw new RateLimitError(retryAfter);
    }
}

async function pruneExpired(db) {
    const now = Math.floor(Date.now() / 1000);
    await db.batch([
        db.prepare('DELETE FROM rate_limits WHERE expires_at < ?').bind(now),
        db.prepare('DELETE FROM links WHERE expires_at IS NOT NULL AND expires_at < ?').bind(now)
    ]);
}

// ============================================================================
// HTTP HELPERS
// ============================================================================

function jsonResponse(body, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            // Responses can carry decrypted contact details — never cache them.
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            ...extraHeaders
        }
    });
}

async function readJsonBody(request) {
    const declared = Number(request.headers.get('Content-Length'));
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
        throw new ValidationError('Request body too large');
    }

    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
        throw new ValidationError('Request body too large');
    }
    if (!text) return {};

    try {
        const parsed = JSON.parse(text);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
        throw new ValidationError('Invalid JSON body');
    }
}

function assertValidId(id) {
    if (!id || !ID_PATTERN.test(id)) {
        throw new ValidationError('Invalid link ID');
    }
    return id;
}

/** Record an analytics event without ever failing the caller's request. */
function trackEvent(ctx, eventType, linkType) {
    const promise = ctx.db
        .prepare('INSERT INTO analytics (event_type, link_type) VALUES (?, ?)')
        .bind(eventType, linkType)
        .run()
        .catch(error => console.error('Analytics write failed:', error));

    ctx.waitUntil(promise);
}

// ============================================================================
// ROUTER
// ============================================================================

export async function onRequest(context) {
    const { request, env } = context;
    const db = env.DB;

    const segments = new URL(request.url).pathname
        .replace(/^\/api\/?/, '')
        .split('/')
        .filter(Boolean);
    const action = segments[0];

    const ctx = {
        request,
        env,
        db,
        ip: request.headers.get('CF-Connecting-IP') || 'unknown',
        waitUntil: promise => context.waitUntil(promise)
    };

    try {
        if (!db) {
            throw new ConfigError('D1 binding "DB" is not configured');
        }

        if (Math.random() < PRUNE_PROBABILITY) {
            ctx.waitUntil(pruneExpired(db).catch(error => {
                console.error('Prune failed:', error);
            }));
        }

        if (request.method !== 'POST') {
            return jsonResponse({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
        }

        if (action === 'create') {
            return await handleCreate(ctx);
        }
        if (action === 'decrypt') {
            return await handleDecrypt(ctx, segments[1]);
        }
        if (action === 'delete') {
            return await handleDelete(ctx, segments[1]);
        }

        return jsonResponse({ error: 'Not found' }, 404);
    } catch (error) {
        return errorResponse(error);
    }
}

/**
 * Map an internal error to a client-safe response.
 *
 * Only ValidationError messages reach the caller. Everything else is logged and
 * answered generically so that configuration state, D1 errors and crypto
 * failures are not distinguishable from outside.
 */
function errorResponse(error) {
    if (error instanceof ValidationError) {
        return jsonResponse({ error: error.message }, 400);
    }

    if (error instanceof RateLimitError) {
        return jsonResponse(
            { error: 'Rate limit exceeded. Please try again shortly.' },
            429,
            { 'Retry-After': String(error.retryAfter) }
        );
    }

    if (error instanceof ConfigError) {
        console.error('Configuration error:', error.message);
    } else {
        console.error('Unhandled API error:', error);
    }

    return jsonResponse({ error: 'Internal server error' }, 500);
}

// ============================================================================
// HANDLERS
// ============================================================================

/**
 * Create a protected link.
 *
 * Returns a one-time delete token alongside the ID. The token is never stored
 * in plaintext, so it cannot be recovered from the database — losing it means
 * the link can only be removed by an operator.
 */
async function handleCreate(ctx) {
    await enforceRateLimit(ctx.db, 'create', ctx.ip);

    const { value, type, captchaToken, ttlDays } = await readJsonBody(ctx.request);

    if (!await verifyCaptcha(captchaToken, ctx.env, ctx.ip)) {
        return jsonResponse({ error: 'CAPTCHA verification failed' }, 403);
    }

    if (!value || typeof value !== 'string' || value.length > 254) {
        throw new ValidationError('Invalid value');
    }
    assertValidType(type);

    const sanitizedValue = type === 'email' ? value.trim() : sanitizePhone(value);
    const isValid = type === 'email'
        ? validateEmail(sanitizedValue)
        : validatePhone(sanitizedValue);

    if (!isValid) {
        throw new ValidationError('Invalid value');
    }

    const ttl = parseTtlDays(ttlDays, ctx.env);
    const expiresAt = ttl === null
        ? null
        : Math.floor(Date.now() / 1000) + Math.round(ttl * 86400);

    const encryptedData = await encryptData(sanitizedValue, ctx.env);
    const deleteToken = generateDeleteToken();
    const deleteTokenHash = await sha256Hex(deleteToken);

    const MAX_ATTEMPTS = 5;
    let id = null;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const candidate = generateShortId();
        try {
            await ctx.db.prepare(
                `INSERT INTO links (id, encrypted_data, type, delete_token_hash, expires_at)
                 VALUES (?, ?, ?, ?, ?)`
            ).bind(candidate, encryptedData, type, deleteTokenHash, expiresAt).run();

            id = candidate;
            break;
        } catch (error) {
            const message = String(error && error.message);
            const isCollision = /constraint|unique/i.test(message);
            if (!isCollision) throw error;
            console.warn(`ID collision on attempt ${attempt}/${MAX_ATTEMPTS}`);
        }
    }

    if (!id) {
        throw new Error('Failed to generate a unique link ID');
    }

    trackEvent(ctx, 'generate', type);

    return jsonResponse({ id, deleteToken, expiresAt });
}

/**
 * Unlock a link and return the plaintext value.
 */
async function handleDecrypt(ctx, rawId) {
    await enforceRateLimit(ctx.db, 'decrypt', ctx.ip);

    const id = assertValidId(rawId);
    const { captchaToken } = await readJsonBody(ctx.request);

    if (!await verifyCaptcha(captchaToken, ctx.env, ctx.ip)) {
        return jsonResponse({ error: 'CAPTCHA verification failed' }, 403);
    }

    const link = await ctx.db
        .prepare('SELECT encrypted_data, type, expires_at FROM links WHERE id = ?')
        .bind(id)
        .first();

    const now = Math.floor(Date.now() / 1000);
    if (!link || (link.expires_at && link.expires_at < now)) {
        return jsonResponse({ error: 'Link not found' }, 404);
    }

    const value = await decryptData(link.encrypted_data, ctx.env);

    trackEvent(ctx, 'unlock', link.type);

    return jsonResponse({ value, type: link.type });
}

/**
 * Delete a link using the token issued at creation time.
 *
 * A wrong token and a missing link are answered identically so the endpoint
 * cannot be used to test whether an ID exists.
 */
async function handleDelete(ctx, rawId) {
    await enforceRateLimit(ctx.db, 'delete', ctx.ip);

    const id = assertValidId(rawId);
    const { deleteToken } = await readJsonBody(ctx.request);

    if (!deleteToken || typeof deleteToken !== 'string' || deleteToken.length > 256) {
        throw new ValidationError('Invalid delete token');
    }

    const deleteTokenHash = await sha256Hex(deleteToken);
    const deleted = await ctx.db
        .prepare('DELETE FROM links WHERE id = ? AND delete_token_hash = ? RETURNING type')
        .bind(id, deleteTokenHash)
        .first();

    if (!deleted) {
        return jsonResponse({ error: 'Link not found' }, 404);
    }

    trackEvent(ctx, 'delete', deleted.type);

    return jsonResponse({ deleted: true });
}
