// ============================================================================
// ENCRYPTION UTILITIES
// ============================================================================

/**
 * Get encryption key from environment variable
 */
async function getEncryptionKey(env) {
    if (!env.ENCRYPTION_KEY) {
        throw new Error('ENCRYPTION_KEY environment variable not set');
    }

    const keyString = env.ENCRYPTION_KEY;
    const keyBytes = Uint8Array.from(atob(keyString), c => c.charCodeAt(0));

    return await crypto.subtle.importKey(
        'raw',
        keyBytes,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

/**
 * Encrypt data server-side
 */
async function encryptData(value, env) {
    const key = await getEncryptionKey(env);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(value);

    const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        encoded
    );

    // Combine IV + encrypted data
    const combined = new Uint8Array(iv.length + encrypted.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(encrypted), iv.length);

    // Convert to base64url
    return btoa(String.fromCharCode(...combined))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
}

/**
 * Decrypt data server-side
 */
async function decryptData(encryptedData, env) {
    const key = await getEncryptionKey(env);

    // Convert from base64url
    let base64 = encryptedData
        .replace(/-/g, '+')
        .replace(/_/g, '/');
    while (base64.length % 4) base64 += '=';

    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }

    // Extract IV and encrypted data
    const iv = bytes.slice(0, 12);
    const encryptedBytes = bytes.slice(12);

    const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        encryptedBytes
    );

    return new TextDecoder().decode(decrypted);
}

// ============================================================================
// CAPTCHA VERIFICATION
// ============================================================================

async function verifyCaptcha(token, env) {
    // Skip verification if TURNSTILE_SECRET_KEY is not configured
    if (!env.TURNSTILE_SECRET_KEY) {
        console.warn('TURNSTILE_SECRET_KEY not set - skipping CAPTCHA verification');
        return { success: true };
    }

    // Require token if TURNSTILE_SECRET_KEY is configured
    if (!token) {
        console.warn('No CAPTCHA token provided');
        return { success: false, 'error-codes': ['missing-input-response'] };
    }

    try {
        const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                secret: env.TURNSTILE_SECRET_KEY,
                response: token
            })
        });

        const data = await response.json();

        // Log detailed response for debugging
        if (!data.success) {
            console.error('CAPTCHA verification failed:', {
                success: data.success,
                'error-codes': data['error-codes'],
                hostname: data.hostname,
                challenge_ts: data.challenge_ts
            });
        }

        return data;
    } catch (error) {
        console.error('CAPTCHA verification error:', error);
        return { success: false, error: error.message };
    }
}

// ============================================================================
// VALIDATION
// ============================================================================

function sanitizePhone(phone) {
    // Remove all non-digit characters
    return phone.replace(/\D/g, '');
}

function validateEmail(email) {
    if (!email || typeof email !== 'string') return false;
    if (email.length > 254) return false;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
}

function validatePhone(phone) {
    if (!phone || typeof phone !== 'string') return false;
    const sanitized = sanitizePhone(phone);
    return sanitized.length >= 7 && sanitized.length <= 20;
}

function validateValue(value, type) {
    if (type === 'email') {
        return validateEmail(value);
    } else {
        return validatePhone(value);
    }
}

function validateType(type) {
    if (!['email', 'phone', 'whatsapp', 'telegram'].includes(type)) {
        throw new Error('Invalid type');
    }
    return true;
}

// ============================================================================
// RATE LIMITING
// ============================================================================

const rateLimitMap = new Map();

function checkRateLimit(ip, maxRequests = 10, windowMs = 60000) {
    const now = Date.now();
    const record = rateLimitMap.get(ip) || { count: 0, resetTime: now + windowMs };

    if (now > record.resetTime) {
        record.count = 0;
        record.resetTime = now + windowMs;
    }

    record.count++;
    rateLimitMap.set(ip, record);

    return record.count <= maxRequests;
}

// ============================================================================
// API HANDLERS
// ============================================================================

export async function onRequest(context) {
    const url = new URL(context.request.url);
    const path = url.pathname.replace('/api/', '').split('/');
    const action = path[0];
    const db = context.env.DB;
    const env = context.env;

    try {
        if (context.request.method === 'POST' && action === 'create') {
            return handleCreate(context.request, db, env);
        } else if (context.request.method === 'POST' && action === 'decrypt') {
            const id = path[1];
            return handleDecrypt(id, db, env, context.request);
        }

        return new Response('Not Found', { status: 404 });
    } catch (error) {
        console.error('API Error:', error);
        return new Response(JSON.stringify({ error: 'Internal server error' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

/**
 * Encrypt endpoint - encrypts value server-side
 */
/**
 * Create link - stores encrypted data
 */
async function handleCreate(request, db, env) {
    try {
        const { value, type, captchaToken } = await request.json();

        // Verify CAPTCHA (server-side)
        if (env.TURNSTILE_SECRET_KEY) {
            const captchaResult = await verifyCaptcha(captchaToken, env);
            if (!captchaResult.success) {
                return new Response(JSON.stringify({
                    error: 'CAPTCHA verification failed',
                    details: captchaResult
                }), {
                    status: 403,
                    headers: { 'Content-Type': 'application/json' }
                });
            }
        }

        // Validate input value
        if (!value || typeof value !== 'string' || value.length > 254) {
            throw new Error('Invalid value');
        }
        let sanitizedValue = value.trim();

        // Validate type
        validateType(type);

        if (type !== 'email') {
            sanitizedValue = sanitizePhone(sanitizedValue);
        }

        if (!validateValue(sanitizedValue, type)) {
            throw new Error('Invalid value');
        }

        // Encrypt data
        const encryptedData = await encryptData(sanitizedValue, env);

        // Retry logic for ID collision
        let id;
        let attempts = 0;
        const MAX_ATTEMPTS = 5;
        let created = false;

        while (attempts < MAX_ATTEMPTS && !created) {
            attempts++;
            id = generateShortId();

            try {
                // Try to insert
                await db.prepare('INSERT INTO links (id, encrypted_data, type) VALUES (?, ?, ?)')
                    .bind(id, encryptedData, type)
                    .run();
                created = true;
            } catch (err) {
                // Check if error is due to constraint violation (duplicate ID)
                // D1/Sqlite usually throws an error with "constraint" or "unique" in the message
                const isConstraintError = err.message && (
                    err.message.includes('constraint') ||
                    err.message.includes('UNIQUE') ||
                    err.message.includes('unique')
                );

                if (isConstraintError) {
                    // Collision detected, retry
                    console.warn(`ID collision for ${id}, retrying (attempt ${attempts}/${MAX_ATTEMPTS})`);
                    if (attempts === MAX_ATTEMPTS) {
                        throw new Error('Failed to generate unique ID after multiple attempts');
                    }
                } else {
                    // Other database error, rethrow
                    throw err;
                }
            }
        }

        await db.prepare('INSERT INTO analytics (event_type, link_type) VALUES (?, ?)')
            .bind('generate', type)
            .run();

        return new Response(JSON.stringify({ id }), {
            headers: { 'Content-Type': 'application/json' }
        });
    } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 400 });
    }
}

/**
 * Decrypt endpoint - decrypts and returns plaintext (rate limited)
 */
async function handleDecrypt(id, db, env, request) {
    try {
        const ip = request.headers.get('CF-Connecting-IP') || 'unknown';

        if (!checkRateLimit(ip, 10, 60000)) {
            return new Response(JSON.stringify({ error: 'Rate limit exceeded. Try again in 1 minute.' }), {
                status: 429,
                headers: {
                    'Content-Type': 'application/json',
                    'Retry-After': '60'
                }
            });
        }

        let captchaToken = null;
        try {
            const body = await request.json();
            captchaToken = body && body.captchaToken ? body.captchaToken : null;
        } catch (_) {
            // Ignore invalid/missing JSON
        }

        if (env.TURNSTILE_SECRET_KEY) {
            const captchaResult = await verifyCaptcha(captchaToken, env);
            if (!captchaResult.success) {
                return new Response(JSON.stringify({
                    error: 'CAPTCHA verification failed',
                    details: captchaResult
                }), {
                    status: 403,
                    headers: { 'Content-Type': 'application/json' }
                });
            }
        }

        const link = await db.prepare('SELECT * FROM links WHERE id = ?').bind(id).first();

        if (!link) {
            return new Response(JSON.stringify({ error: 'Link not found' }), { status: 404 });
        }

        const decryptedValue = await decryptData(link.encrypted_data, env);

        // Track analytics
        await db.prepare('INSERT INTO analytics (event_type, link_type) VALUES (?, ?)')
            .bind('unlock', link.type)
            .run()
            .catch(() => { });

        return new Response(JSON.stringify({
            value: decryptedValue,
            type: link.type
        }), {
            headers: { 'Content-Type': 'application/json' }
        });
    } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
    }
}

/**
 * Get link metadata (for backward compatibility)
 */
/**
 * Generate short ID
 */
function generateShortId() {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}
