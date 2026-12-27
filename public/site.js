// AntiScrape — protect contact details from scrapers behind a CAPTCHA.
// Copyright (C) 2026 Elandio
//
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file for the full text.

// CAPTCHA is enforced by the server; this flag only controls whether the widget
// is rendered locally, where no Turnstile secret is configured.
const CAPTCHA_REQUIRED = !window.location.hostname.includes('localhost') && !window.location.hostname.includes('127.0.0.1');

let turnstileToken = null;
let turnstileWaiters = [];

function onTurnstileSuccess(token) {
    turnstileToken = token;
    turnstileWaiters.splice(0).forEach(resolve => resolve(token));
}

function onTurnstileExpired() {
    turnstileToken = null;
}

// --- Turnstile explicit rendering -------------------------------------------
// The site key lives in config.js rather than in each page's markup, so a fork
// only has to change it in one place. A widget marked data-lazy stays unrendered
// until the visitor starts using the form.
function renderTurnstileWidgets() {
    if (!CAPTCHA_REQUIRED || typeof window.turnstile === 'undefined') return;

    const siteKey = (window.ANTISCRAPE_CONFIG || {}).turnstileSiteKey;
    if (!siteKey) {
        console.error('No Turnstile site key configured; see config.js');
        return;
    }

    document.querySelectorAll('.cf-turnstile:not([data-lazy])').forEach(el => {
        if (el.dataset.rendered === 'true') return;
        el.dataset.rendered = 'true';
        window.turnstile.render(el, {
            sitekey: siteKey,
            theme: 'light',
            // The flexible widget needs 300px; very narrow phones get the compact one.
            size: el.parentElement.clientWidth < 300 ? 'compact' : 'flexible',
            callback: onTurnstileSuccess,
            'expired-callback': onTurnstileExpired,
            'timeout-callback': onTurnstileExpired,
            'error-callback': onTurnstileExpired
        });
    });
}

window.__renderTurnstileWidgets = renderTurnstileWidgets;
if (window.__turnstileReady) renderTurnstileWidgets();

/** Reset the widget after a failed submit so the user can retry. */
function resetTurnstile() {
    turnstileToken = null;
    if (typeof window.turnstile !== 'undefined') {
        try { window.turnstile.reset(); } catch (_) { /* no widget rendered */ }
    }
}

/**
 * Resolve with a CAPTCHA token, giving a check that is still running a few
 * seconds to finish. Throws a message fit to show if none arrives.
 */
async function getCaptchaToken() {
    if (!CAPTCHA_REQUIRED || turnstileToken) return turnstileToken;

    if (typeof window.turnstile === 'undefined') {
        throw new Error('The security check did not load. Turn off any content blocker for this page and reload.');
    }

    const token = await new Promise(resolve => {
        turnstileWaiters.push(resolve);
        setTimeout(() => resolve(null), 6000);
    });
    if (!token) throw new Error('Complete the security check above, then try again.');
    return token;
}

// ============================================================================
// SHARED HELPERS
// ============================================================================

const $ = id => document.getElementById(id);

/** POST JSON to the API. Throws an Error carrying .status on any failure. */
async function postJson(path, body, fallbackMessage) {
    let response;
    try {
        response = await fetch(path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
    } catch (_) {
        throw new Error('Could not reach AntiScrape. Check your connection and try again.');
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = {
            403: 'The security check did not pass. Please try it again.',
            429: 'Too many requests. Wait a minute, then try again.'
        }[response.status] || (response.status === 400 && data.error) || fallbackMessage;
        throw Object.assign(new Error(message), { status: response.status });
    }
    return data;
}

/** Copy text and confirm it on the button. */
async function copyText(button, text) {
    const label = button.dataset.label || (button.dataset.label = button.textContent);
    try {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied';
    } catch (_) {
        button.textContent = 'Copy failed, select it instead';
    }
    setTimeout(() => { button.textContent = label; }, 2000);
}

function showError(el, message) {
    el.textContent = message;
    el.hidden = !message;
}

function isValidEmail(email) {
    return typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Mirrors the server rule: 7-15 digits (E.164 allows at most 15). */
function isValidPhone(value) {
    const digits = String(value).replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
}

/**
 * Pull the link ID out of whatever the user pasted: a full URL, a /u/ path, or
 * the bare code. Returns null if nothing usable is found.
 */
function extractLinkId(input) {
    const value = String(input || '').trim();
    if (!value) return null;

    const fromPath = value.match(/\/u\/([A-Za-z0-9]+)/);
    if (fromPath) return fromPath[1];

    return /^[A-Za-z0-9]{4,32}$/.test(value) ? value : null;
}

/** Build a display-only preview, e.g. k......@example.com or 15550 *** ****. */
function maskValue(value, type) {
    if (!value) return '';

    if (type === 'email') {
        const [local, domain] = value.split('@');
        if (!domain) return value;
        return `${local.charAt(0)}......@${domain}`;
    }

    const digits = value.replace(/\D/g, '');
    if (digits.length > 6) {
        return value.substring(0, value.length - 6) + ' *** ****';
    }
    return '*** ****';
}

function escapeHtml(text) {
    return text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

const DELETE_PROMPT = 'Permanently delete this link? Anyone you have already shared it with will no longer be able to open it. This cannot be undone.';

// ============================================================================
// GENERATOR (home, /mailhider/, /phonehider/)
// ============================================================================

const PHONE_ERROR = 'Use 7 to 15 digits, starting with your country code.';
const KINDS = {
    email: { noun: 'Your email', label: 'Your email address', placeholder: 'you@example.com', submit: 'Hide my email', sample: 'hello@example.com', hint: 'Sample. Scratch it to see the email.', error: 'That needs an @ and a domain, like you@example.com.', link: 'Email me' },
    phone: { noun: 'Your number', label: 'Your phone number, with country code', placeholder: '+1 555 010 0123', submit: 'Hide my number', sample: '+1 555 010 0123', hint: 'Sample. Scratch it to see the number.', error: PHONE_ERROR, link: 'Call me' },
    whatsapp: { noun: 'Your WhatsApp', label: 'Your WhatsApp number, with country code', placeholder: '+1 555 010 0123', submit: 'Hide my WhatsApp', sample: '+1 555 010 0123', hint: 'Sample. Scratch it to see the number.', error: PHONE_ERROR, link: 'WhatsApp me' },
    telegram: { noun: 'Your Telegram', label: 'Your Telegram number, with country code', placeholder: '+1 555 010 0123', submit: 'Hide my Telegram', sample: '+1 555 010 0123', hint: 'Sample. Scratch it to see the number.', error: PHONE_ERROR, link: 'Message me' }
};
const OPENING = [[.03, .28], [.2, .78], [.25, .2], [.4, .74], [.45, .25], [.56, .62]];

function initGenerator() {
    const form = $('generatorForm');
    const input = $('inputField');
    const submit = $('submitBtn');
    const error = $('errorMsg');
    const printed = $('printed');
    const toggle = $('toggle');
    const captcha = form.querySelector('.cf-turnstile');
    const kinds = form.querySelectorAll('[name=kind]');

    let kind = (form.querySelector('[name=kind]:checked') || {}).value || form.dataset.kind;
    let result = null; // { url, deleteToken } once a link exists

    const foil = new Foil($('window'), { start: OPENING, onClear: showStatus });
    const print = text => { printed.textContent = text; fitType(printed, 120); };
    const showSample = () => { print(KINDS[kind].sample); foil.coat().then(() => foil.open()); };

    function showStatus() {
        toggle.textContent = foil.state === 'clear' ? 'Cover it again' : 'Scratch it for me';
        toggle.hidden = !result && Boolean(input.value);
        $('hint').textContent = result ? 'This is what everyone sees first.'
            : input.value ? 'Not hidden yet' : KINDS[kind].hint;
    }

    function applyKind() {
        const k = KINDS[kind];
        if ($('noun')) $('noun').textContent = k.noun;
        $('inputLabel').textContent = k.label;
        submit.textContent = k.submit;
        input.type = kind === 'email' ? 'email' : 'tel';
        input.autocomplete = kind === 'email' ? 'email' : 'tel';
        input.placeholder = k.placeholder;
        showError(error, '');
    }

    // Typing prints onto the card uncovered; submitting is what covers it.
    function onInput() {
        if (captcha.hasAttribute('data-lazy')) {
            captcha.removeAttribute('data-lazy');
            renderTurnstileWidgets();
        }
        showError(error, '');
        const value = input.value.trim();
        if (value) { foil.off(); print(value); } else showSample();
        showStatus();
    }

    kinds.forEach(radio => radio.addEventListener('change', () => {
        // A number is still a number between phone, WhatsApp and Telegram.
        if (kind === 'email' || radio.value === 'email') input.value = '';
        kind = radio.value;
        applyKind();
        if (!input.value) showSample();
        showStatus();
    }));

    input.addEventListener('input', onInput);

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (submit.disabled) return;

        const raw = input.value.trim();
        const value = kind === 'email' ? raw : raw.replace(/\D/g, '');
        if (!(kind === 'email' ? isValidEmail(value) : isValidPhone(value))) {
            showError(error, KINDS[kind].error);
            input.focus();
            return;
        }

        const type = kind;
        const lock = on => { submit.disabled = input.readOnly = on; kinds.forEach(r => { r.disabled = on; }); };
        lock(true);
        submit.textContent = 'Hiding…';
        showError(error, '');

        try {
            const captchaToken = await getCaptchaToken();
            const data = await postJson('/api/create', { value, type, captchaToken },
                'Could not create the link. Please try again.');

            result = { url: `${window.location.origin}/u/${data.id}`, deleteToken: data.deleteToken || '' };
            // Read back by /success for embed codes and the backup file.
            sessionStorage.setItem('shortId', data.id);
            sessionStorage.setItem('originalValue', value);
            sessionStorage.setItem('type', type);
            sessionStorage.setItem('deleteToken', result.deleteToken);

            foil.coat();
            form.hidden = true;
            $('done').hidden = false;
            $('generatedLink').textContent = result.url.replace(/^https?:\/\//, '');
            $('deleteTokenDisplay').textContent = result.deleteToken;
            $('generatedLink').focus({ preventScroll: true });
            showStatus();
        } catch (err) {
            showError(error, err.message);
        } finally {
            lock(false);
            submit.textContent = KINDS[kind].submit;
            // Tokens are single-use, whether or not the request succeeded.
            if (turnstileToken) resetTurnstile();
        }
    });

    $('copyLinkBtn').addEventListener('click', e => copyText(e.currentTarget, result.url));
    $('copyHtmlBtn').addEventListener('click', e => copyText(e.currentTarget, `<a href="${result.url}">${KINDS[kind].link}</a>`));
    $('copyDeleteTokenBtn').addEventListener('click', e => copyText(e.currentTarget, result.deleteToken));
    $('againBtn').addEventListener('click', () => {
        result = null;
        input.value = '';
        $('done').hidden = true;
        form.hidden = false;
        showSample();
        showStatus();
        input.focus({ preventScroll: true });
    });
    toggle.addEventListener('click', () => {
        if (foil.state !== 'clear') foil.clear();
        else if (result) foil.coat();
        else foil.coat().then(() => foil.open());
        showStatus();
    });

    applyKind();
    document.fonts.ready.then(() => {
        // A browser may restore typed text after a reload or Back.
        if (input.value) { onInput(); return; }
        print(KINDS[kind].sample);
        foil.open();
        showStatus();
    });
    window.addEventListener('resize', () => fitType(printed, 120));
}

// ============================================================================
// HOME PAGE: "see your page the way a scraper does". Runs entirely in the tab.
// ============================================================================

function initScraperView() {
    const source = $('scanSource');
    const swap = $('scanSwap');
    const FIND = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(\+?\d[\d\s().-]{6,}\d)/g;
    const SAMPLE_LINK = 'https://antiscrape.xyz/u/';
    let original = null;

    source.value = `<footer>
  <p>Booking and press</p>
  <a href="mailto:hello@example.com">hello@example.com</a>
  <a href="tel:+15550100123">+1 555 010 0123</a>
  <a href="https://wa.me/15550100123">WhatsApp</a>
</footer>`;

    function scan() {
        const text = source.value;
        const hits = [...text.matchAll(FIND)].filter(m => m[1] || isValidPhone(m[2]));

        const glow = $('scanGlow');
        glow.textContent = '';
        let at = 0;
        for (const hit of hits) {
            const mark = document.createElement('mark');
            mark.textContent = hit[0];
            glow.append(text.slice(at, hit.index), mark);
            at = hit.index + hit[0].length;
        }
        glow.append(text.slice(at) + '\n');

        const unique = new Map();
        for (const hit of hits) {
            const key = hit[1] ? hit[1].toLowerCase() : hit[2].replace(/\D/g, '');
            if (!unique.has(key)) unique.set(key, [hit[0], hit[1] ? 'Email' : 'Phone']);
        }
        $('scanHaul').replaceChildren(...[...unique.values()].map(cells => {
            const row = document.createElement('li');
            row.append(...cells.map(cell => Object.assign(document.createElement('span'), { textContent: cell })));
            return row;
        }));

        $('scanCount').textContent = unique.size ? `${unique.size} ${unique.size > 1 ? 'things' : 'thing'} to take`
            : text.trim() ? 'Nothing to take' : 'Paste something to check';
        swap.textContent = original !== null ? 'Put them back' : 'Preview with links';
        swap.hidden = !unique.size && original === null;
    }

    source.addEventListener('input', () => { original = null; scan(); });
    swap.addEventListener('click', () => {
        if (original !== null) {
            source.value = original;
            original = null;
        } else {
            original = source.value;
            source.value = original
                .replace(/https?:\/\/wa\.me\/\+?\d+/g, SAMPLE_LINK + 'bJfQvDtMxK')
                .replace(/mailto:[^"'\s>]+/g, SAMPLE_LINK + 'kRqmTxVbZd')
                .replace(/tel:[^"'>]+/g, SAMPLE_LINK + 'wPzLcNhYsG')
                .replace(FIND, (all, email, phone) => email ? 'Email me' : isValidPhone(phone) ? 'Call me' : all);
        }
        scan();
    });
    scan();
}

/** The three "what happens to your address" cards. */
function initSteps() {
    const boxes = document.querySelectorAll('.steps .window');
    const fit = () => boxes.forEach(box => fitType(box.firstElementChild, 44));
    document.fonts.ready.then(() => {
        fit();
        boxes.forEach(box => {
            if (box.dataset.foil) new Foil(box, { start: JSON.parse(box.dataset.foil), live: box.dataset.foil !== '[]' });
        });
    });
    window.addEventListener('resize', fit);
}

// ============================================================================
// UNLOCK PAGE (/u/:id)
// ============================================================================

function initUnlock() {
    const pathParts = window.location.pathname.split('/').filter(Boolean);
    // Handle both /u/abc12 and /u/?id=abc12 (fallback)
    let shortId = pathParts[pathParts.length - 1];
    if (!shortId || shortId === 'index.html' || shortId === 'u') {
        shortId = new URLSearchParams(window.location.search).get('id');
    }

    const button = $('unlockBtn');
    const error = $('unlockError');
    const result = $('resultDisplay');
    const foil = new Foil($('window'), { start: [], live: false });
    const print = text => { result.textContent = text; fitType(result, 104); };
    window.addEventListener('resize', () => { if (result.textContent) fitType(result, 104); });

    function showDead() {
        $('title').textContent = 'This link doesn’t work any more';
        $('note').textContent = 'It may have been deleted, or the address may be mistyped.';
        $('captchaSection').hidden = true;
        $('deadSection').hidden = false;
        foil.off();
        document.fonts.ready.then(() => print('Nothing here'));
    }

    if (!shortId) {
        showDead();
        return;
    }

    button.addEventListener('click', async () => {
        button.disabled = true;
        button.textContent = 'Checking…';
        showError(error, '');

        let data;
        try {
            const captchaToken = await getCaptchaToken();
            data = await postJson(`/api/decrypt/${encodeURIComponent(shortId)}`, { captchaToken },
                'This link could not be opened. Please try again.');
        } catch (err) {
            if (err.status === 404 || err.status === 400) {
                showDead();
                return;
            }
            showError(error, err.message);
            button.disabled = false;
            button.textContent = 'Show me';
            if (turnstileToken) resetTurnstile();
            return;
        }

        const { value, type } = data;
        const digits = value.replace(/\D/g, '');
        const isChat = type === 'whatsapp' || type === 'telegram';
        const shown = isChat ? `+${digits}` : value;

        print(shown);
        await foil.clear();

        $('title').textContent = {
            email: 'Here’s their email address',
            whatsapp: 'Here’s their WhatsApp number',
            telegram: 'Here’s their Telegram number'
        }[type] || 'Here’s their phone number';

        const copyBtn = $('copyBtn');
        copyBtn.textContent = type === 'email' ? 'Copy address' : 'Copy number';
        copyBtn.addEventListener('click', () => copyText(copyBtn, shown));

        // No call button for plain numbers: the stored value has no "+", so a
        // tel: link could dial the wrong place.
        const action = $('actionBtn');
        if (type === 'email') {
            action.textContent = 'Write an email';
            action.href = `mailto:${encodeURIComponent(value).replace('%40', '@')}`;
        } else if (isChat) {
            action.textContent = type === 'whatsapp' ? 'Open WhatsApp' : 'Open Telegram';
            // Telegram reads t.me/<digits> as a username; phone links need the "+".
            action.href = type === 'whatsapp' ? `https://wa.me/${digits}` : `https://t.me/+${digits}`;
            action.target = '_blank';
            action.rel = 'noopener noreferrer';
        } else {
            action.hidden = true;
        }

        $('captchaSection').hidden = true;
        $('successSection').hidden = false;
        $('title').focus({ preventScroll: true });
    });
}

// ============================================================================
// REVOKE PAGE (/revoke)
// ============================================================================
// Where a delete token is redeemed later on. The token is only ever sent in a
// POST body, never in the URL, so it stays out of history and referrers.

function initRevoke() {
    const form = $('revokeForm');
    const linkInput = $('revokeLink');
    const tokenInput = $('revokeToken');
    const button = $('revokeBtn');
    const error = $('revokeError');

    // Allow ?id=... to prefill the link field. Never accept a token this way.
    const prefill = extractLinkId(new URLSearchParams(window.location.search).get('id'));
    if (prefill) {
        linkInput.value = `${window.location.origin}/u/${prefill}`;
        tokenInput.focus();
    }

    form.addEventListener('submit', async event => {
        event.preventDefault();
        showError(error, '');

        const id = extractLinkId(linkInput.value);
        const deleteToken = tokenInput.value.trim();

        if (!id) {
            showError(error, 'That does not look like an AntiScrape link. Paste the full link or just its code.');
            linkInput.focus();
            return;
        }
        if (!deleteToken) {
            showError(error, 'Enter your delete token.');
            tokenInput.focus();
            return;
        }
        if (!confirm(DELETE_PROMPT)) return;

        button.disabled = true;
        button.textContent = 'Deleting…';
        try {
            await postJson(`/api/delete/${encodeURIComponent(id)}`, { deleteToken },
                'Could not delete the link. Please try again.');
            form.hidden = true;
            $('revokeSuccess').hidden = false;
            $('revokeSuccess').focus();
        } catch (err) {
            // The API answers alike for a bad token and a missing link, so it
            // cannot be used to probe which IDs exist.
            showError(error, err.status === 404
                ? 'That link and token do not match. Check both, or the link may already be deleted.'
                : err.message);
            button.disabled = false;
            button.textContent = 'Delete this link permanently';
        }
    });
}

// ============================================================================
// SUCCESS PAGE (/success): embed codes, backup file and the delete token
// ============================================================================

function initSuccess() {
    const shortId = sessionStorage.getItem('shortId');
    const originalValue = sessionStorage.getItem('originalValue');
    const type = sessionStorage.getItem('type');
    const deleteToken = sessionStorage.getItem('deleteToken');

    if (!shortId || !originalValue) {
        window.location.replace('/');
        return;
    }

    const isEmail = type === 'email';
    const fullUrl = `${window.location.origin}/u/${shortId}`;
    const maskedValue = maskValue(originalValue, type);

    const plainCode = `Find my ${isEmail ? 'email' : 'contact'} here: ${fullUrl}`;
    const htmlCode = `<a target="_blank" href="${fullUrl}">${fullUrl}</a>`;
    const popupCode = `<a href="${fullUrl}" onclick="window.open('${fullUrl}','antiscrape','width=600,height=700,resizable=yes,scrollbars=yes'); return false;">${escapeHtml(maskedValue)}</a>`;

    $('generatedLink').textContent = fullUrl.replace(/^https?:\/\//, '');
    $('testLinkBtn').href = `/u/${shortId}`;
    $('maskedValue').textContent = maskedValue;
    $('plainCode').textContent = plainCode;
    $('htmlCode').textContent = htmlCode;
    $('popupCode').textContent = popupCode;

    $('copyLinkBtn').addEventListener('click', e => copyText(e.currentTarget, fullUrl));
    document.querySelectorAll('[data-copy]').forEach(button => {
        button.addEventListener('click', () => copyText(button, $(button.dataset.copy).textContent));
    });

    // --- Delete token ---
    // Shown only once: the server stores a hash, so it cannot be recovered
    // later. Losing it means the link can no longer be revoked by its owner.
    if (deleteToken) {
        $('deleteSection').hidden = false;
        $('deleteTokenDisplay').textContent = deleteToken;

        const deleteBtn = $('deleteLinkBtn');
        const status = $('deleteStatus');
        deleteBtn.addEventListener('click', async () => {
            if (!confirm(DELETE_PROMPT)) return;
            deleteBtn.disabled = true;
            try {
                await postJson(`/api/delete/${encodeURIComponent(shortId)}`, { deleteToken },
                    'Could not delete the link. Please try again.');
                ['shortId', 'originalValue', 'type', 'deleteToken'].forEach(key => sessionStorage.removeItem(key));
                status.textContent = 'This link has been permanently deleted.';
                deleteBtn.hidden = true;
            } catch (err) {
                deleteBtn.disabled = false;
                status.textContent = err.status === 404 ? 'This link has already been deleted.' : err.message;
            }
        });
    }

    $('downloadBtn').addEventListener('click', () => {
        const deleteSectionText = deleteToken
            ? `Delete Token (keep this private):
${deleteToken}

To delete this link later, go to ${window.location.origin}/revoke
and enter your link along with this token.

Keep this file somewhere safe. The token is shown only once and cannot be
recovered. Without it, you will need to contact us to remove the link.
`
            : '';

        const content = `AntiScrape Protected Link
Generated: ${new Date().toLocaleString()}

Your Protected Link:
${fullUrl}

Original ${isEmail ? 'Email' : 'Phone Number'}:
${originalValue}

${deleteSectionText}
Code Examples:
--------------

1. Direct Link

Plain Text:
${plainCode}

HTML:
${htmlCode}

2. Popup Window

Masked ${isEmail ? 'Email' : 'Phone'}:
${maskedValue}

HTML with Popup:
${popupCode}

---
Generated by AntiScrape (antiscrape.xyz)
`;
        const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `antiscrape-link-${shortId}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    });
}

// ============================================================================
// START
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
    renderTurnstileWidgets();

    if (document.querySelector('.rose')) {
        requestAnimationFrame(() => setTimeout(ornaments)); // after first paint
        let timer;
        window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(ornaments, 150); });
    }

    if ($('generatorForm')) initGenerator();
    if ($('scanSource')) initScraperView();
    if (document.querySelector('.steps')) initSteps();
    if ($('unlockPage')) initUnlock();
    if ($('revokeForm')) initRevoke();
    if ($('successPage')) initSuccess();
});
