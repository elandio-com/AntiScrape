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

function onTurnstileSuccess(token) {
    turnstileToken = token;
}

function onTurnstileExpired() {
    turnstileToken = null;
}

// --- Turnstile explicit rendering -------------------------------------------
// The site key lives in config.js rather than in each page's markup, so a fork
// only has to change it in one place.
function renderTurnstileWidgets() {
    if (!CAPTCHA_REQUIRED || typeof window.turnstile === 'undefined') return;

    const siteKey = (window.ANTISCRAPE_CONFIG || {}).turnstileSiteKey;
    if (!siteKey) {
        console.error('No Turnstile site key configured; see config.js');
        return;
    }

    document.querySelectorAll('.cf-turnstile').forEach(el => {
        if (el.dataset.rendered === 'true') return;
        el.dataset.rendered = 'true';
        window.turnstile.render(el, {
            sitekey: siteKey,
            theme: 'light',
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

document.addEventListener('DOMContentLoaded', async () => {
    renderTurnstileWidgets();

    // --- Shared Modal Logic ---
    const errorModal = document.getElementById('errorModal');
    const errorModalMessage = document.getElementById('errorModalMessage');
    const closeErrorModal = document.getElementById('closeErrorModal');

    window.showErrorModal = function (message) {
        if (errorModalMessage && errorModal) {
            errorModalMessage.textContent = message;
            errorModal.classList.remove('hidden');
        } else {
            alert(message); // Fallback
        }
    };

    if (closeErrorModal && errorModal) {
        closeErrorModal.addEventListener('click', () => {
            errorModal.classList.add('hidden');
        });
        errorModal.addEventListener('click', (e) => {
            if (e.target === errorModal) {
                errorModal.classList.add('hidden');
            }
        });
    }

    // --- Accordion Logic (Shared) ---
    document.querySelectorAll('.faq-toggle').forEach(button => {
        button.addEventListener('click', () => {
            const content = button.nextElementSibling;
            const icon = button.querySelector('.faq-icon');
            const isOpen = content.style.maxHeight && content.style.maxHeight !== '0px';

            document.querySelectorAll('.faq-content').forEach(item => {
                if (item !== content) {
                    item.style.maxHeight = '0px';
                    item.previousElementSibling.querySelector('.faq-icon').style.transform = 'rotate(0deg)';
                }
            });

            if (isOpen) {
                content.style.maxHeight = '0px';
                icon.style.transform = 'rotate(0deg)';
            } else {
                content.style.maxHeight = content.scrollHeight + 'px';
                icon.style.transform = 'rotate(180deg)';
            }
        });
    });

    // --- Generator Logic (Email & Phone) ---
    const generatorForm = document.getElementById('generatorForm');
    if (generatorForm) {
        const inputField = document.getElementById('inputField');
        const errorMsg = document.getElementById('errorMsg');
        const loadingIndicator = document.getElementById('loadingIndicator');
        const type = generatorForm.dataset.type; // 'email' or 'phone'

        // Phone specific toggles
        let phoneMode = 'phone'; // 'phone', 'whatsapp', 'telegram'
        if (type === 'phone') {
            const inputLabel = document.getElementById('inputLabel');

            document.querySelectorAll('.phone-mode-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    // Reset all
                    document.querySelectorAll('.phone-mode-btn').forEach(b => {
                        b.classList.remove('bg-brand', 'text-white', 'border-brand');
                        b.classList.add('bg-white', 'text-gray-700', 'border-gray-200');
                    });
                    // Set active
                    btn.classList.remove('bg-white', 'text-gray-700', 'border-gray-200');
                    btn.classList.add('bg-brand', 'text-white', 'border-brand');
                    phoneMode = btn.dataset.mode;

                    // Update label and placeholder
                    if (phoneMode === 'whatsapp') {
                        inputLabel.textContent = 'WhatsApp Number';
                    } else if (phoneMode === 'telegram') {
                        inputLabel.textContent = 'Telegram Number';
                    } else {
                        inputLabel.textContent = 'Phone Number';
                    }
                });
            });
        }

        generatorForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            let value = inputField.value.trim();

            // Sanitize phone numbers (remove non-digits)
            if (type === 'phone') {
                value = value.replace(/\D/g, '');
            }

            const isValid = type === 'email' ? isValidEmail(value) : isValidPhone(value);

            if (!isValid) {
                errorMsg.classList.remove('hidden');
                inputField.classList.add('border-red-500');
                return;
            }

            errorMsg.classList.add('hidden');
            inputField.classList.remove('border-red-500');

            if (CAPTCHA_REQUIRED && !turnstileToken) {
                showErrorModal('Please complete the CAPTCHA verification.');
                return;
            }

            // Show loading
            generatorForm.classList.add('hidden');
            loadingIndicator.classList.remove('hidden');

            try {
                // Single API call to create link (handles encryption server-side)
                const finalType = type === 'phone' ? phoneMode : 'email';
                const response = await fetch('/api/create', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        value,
                        type: finalType,
                        captchaToken: turnstileToken
                    })
                });

                const data = await response.json().catch(() => ({}));

                if (!response.ok) {
                    throw new Error(data.error || 'Could not create the link. Please try again.');
                }

                sessionStorage.setItem('shortId', data.id);
                sessionStorage.setItem('originalValue', value);
                sessionStorage.setItem('type', finalType);
                sessionStorage.setItem('deleteToken', data.deleteToken || '');
                window.location.href = '/success.html';

            } catch (error) {
                showErrorModal('Error generating link: ' + error.message);
                loadingIndicator.classList.add('hidden');
                generatorForm.classList.remove('hidden');
                // Turnstile tokens are single-use; issue a fresh one for the retry.
                resetTurnstile();
            }
        });

        // Real-time validation
        inputField.addEventListener('input', () => {
            const value = inputField.value.trim();
            const isValid = type === 'email' ? isValidEmail(value) : isValidPhone(value);

            if (value && !isValid) {
                errorMsg.classList.remove('hidden');
                inputField.classList.add('border-red-500');
            } else {
                errorMsg.classList.add('hidden');
                inputField.classList.remove('border-red-500');
            }
        });
    }

    // --- Unlock Page Logic (/u/index.html) ---
    const unlockPage = document.getElementById('unlockPage');
    if (unlockPage) {
        const pathParts = window.location.pathname.split('/');
        // Handle both /u/abc12 and /u/?id=abc12 (fallback)
        let shortId = pathParts[pathParts.length - 1] || pathParts[pathParts.length - 2];
        if (shortId === 'index.html' || shortId === 'u' || shortId === '') {
            const urlParams = new URLSearchParams(window.location.search);
            shortId = urlParams.get('id');
        }

        if (!shortId) {
            document.getElementById('captchaSection').classList.add('hidden');
            document.getElementById('errorSection').classList.remove('hidden');
            document.getElementById('errorMessage').textContent = 'Invalid Link';
            return;
        }

        const unlockBtn = document.getElementById('unlockBtn');

        unlockBtn.addEventListener('click', async () => {
            if (CAPTCHA_REQUIRED && !turnstileToken) {
                showErrorModal('Please complete the CAPTCHA verification.');
                return;
            }

            document.getElementById('captchaSection').classList.add('hidden');
            document.getElementById('loadingSection').classList.remove('hidden');

            try {
                const response = await fetch(`/api/decrypt/${encodeURIComponent(shortId)}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ captchaToken: turnstileToken })
                });

                const data = await response.json().catch(() => ({}));

                if (!response.ok) {
                    throw new Error(data.error || 'This link could not be opened.');
                }

                const { value, type } = data;

                // Show Result
                document.getElementById('loadingSection').classList.add('hidden');
                const successSection = document.getElementById('successSection');
                successSection.classList.remove('hidden');

                const resultDisplay = document.getElementById('resultDisplay');
                resultDisplay.textContent = value;

                // Configure Action Button
                const actionBtn = document.getElementById('actionBtn');
                const actionText = document.getElementById('actionText');

                if (type === 'whatsapp') {
                    actionText.textContent = 'Open WhatsApp';
                    actionBtn.onclick = () => window.open(`https://wa.me/${value.replace(/\D/g, '')}`, '_blank', 'noopener');
                } else if (type === 'telegram') {
                    actionText.textContent = 'Open Telegram';
                    actionBtn.onclick = () => window.open(`https://t.me/${value.replace(/\D/g, '')}`, '_blank', 'noopener');
                } else {
                    // Email or Phone (Copy mode)
                    actionText.textContent = 'Copy to Clipboard';
                    actionBtn.onclick = async () => {
                        await navigator.clipboard.writeText(value);
                        actionText.textContent = 'Copied!';
                        setTimeout(() => actionText.textContent = 'Copy to Clipboard', 2000);
                    };
                }

            } catch (error) {
                document.getElementById('loadingSection').classList.add('hidden');
                document.getElementById('errorSection').classList.remove('hidden');
                document.getElementById('errorMessage').textContent = error.message;
            }
        });
    }

    // --- Success Page Logic (After Generation) ---
    const successPage = document.getElementById('successPage');
    if (successPage) {
        const shortId = sessionStorage.getItem('shortId');
        const originalValue = sessionStorage.getItem('originalValue');
        const type = sessionStorage.getItem('type');
        const deleteToken = sessionStorage.getItem('deleteToken');

        if (!shortId || !originalValue) {
            window.location.href = '/';
            return;
        }

        const fullUrl = `${window.location.origin}/u/${shortId}`;
        document.getElementById('generatedLink').textContent = fullUrl;

        // Copy Link
        document.getElementById('copyLinkBtn').addEventListener('click', async function () {
            await navigator.clipboard.writeText(fullUrl);
            const original = this.innerHTML;
            this.textContent = 'Copied!';
            setTimeout(() => this.innerHTML = original, 2000);
        });

        // Setup "Test Link" button
        document.getElementById('testLinkBtn').href = `/u/${shortId}`;

        const maskedValue = maskValue(originalValue, type);
        document.getElementById('maskedValue').textContent = maskedValue;
        document.getElementById('typeLabel').textContent = type === 'email' ? 'Email' : 'Phone Number';

        // Generate code examples
        const plainCode = `Find my ${type === 'email' ? 'email' : 'contact'} here: ${fullUrl}`;
        const htmlCode = `<a target="_blank" href="${fullUrl}">${fullUrl}</a>`;
        const popupCode = `<a href="${fullUrl}" onclick="window.open('${fullUrl}','antiscrape','width=600,height=700,resizable=yes,scrollbars=yes'); return false;">${maskedValue}</a>`;

        document.getElementById('plain-code-1').textContent = plainCode;
        document.getElementById('html-code-1').textContent = htmlCode;
        document.getElementById('popup-code').textContent = popupCode;

        // --- Delete token ---
        // Shown only here, and only once: the server stores a hash, so it cannot
        // be recovered later. Losing it means the link can no longer be revoked.
        const deleteSection = document.getElementById('deleteSection');
        if (deleteSection && deleteToken) {
            deleteSection.classList.remove('hidden');
            document.getElementById('deleteTokenDisplay').textContent = deleteToken;

            document.getElementById('copyDeleteTokenBtn').addEventListener('click', async function () {
                await navigator.clipboard.writeText(deleteToken);
                const original = this.textContent;
                this.textContent = 'Copied!';
                setTimeout(() => this.textContent = original, 2000);
            });

            const deleteBtn = document.getElementById('deleteLinkBtn');
            deleteBtn.addEventListener('click', async () => {
                if (!confirm('Permanently delete this link? Anyone you have already shared it with will no longer be able to open it. This cannot be undone.')) {
                    return;
                }

                deleteBtn.disabled = true;
                try {
                    const response = await fetch(`/api/delete/${encodeURIComponent(shortId)}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ deleteToken })
                    });
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok) {
                        throw new Error(data.error || 'Could not delete the link.');
                    }
                    document.getElementById('deleteStatus').textContent = 'This link has been permanently deleted.';
                    deleteBtn.classList.add('hidden');
                } catch (error) {
                    deleteBtn.disabled = false;
                    showErrorModal('Error deleting link: ' + error.message);
                }
            });
        }

        // Tab switching for Option 1
        document.querySelectorAll('.code-tab-btn-1').forEach(btn => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.tab;

                // Update buttons
                document.querySelectorAll('.code-tab-btn-1').forEach(b => {
                    b.classList.remove('border-brand', 'text-brand');
                    b.classList.add('border-transparent', 'text-gray-600');
                });
                btn.classList.remove('border-transparent', 'text-gray-600');
                btn.classList.add('border-brand', 'text-brand');

                // Update content
                document.querySelectorAll('.code-tab-content-1').forEach(content => {
                    content.classList.add('hidden');
                });
                document.getElementById(`${tab}-tab-1`).classList.remove('hidden');
            });
        });

        // Copy code buttons
        document.querySelectorAll('.copy-code-btn').forEach(btn => {
            btn.addEventListener('click', async function () {
                const targetId = this.dataset.target;
                const code = document.getElementById(targetId).textContent;
                await navigator.clipboard.writeText(code);
                const original = this.textContent;
                this.textContent = 'Copied!';
                setTimeout(() => this.textContent = original, 2000);
            });
        });

        // Download button
        document.getElementById('downloadBtn').addEventListener('click', () => {
            const deleteSectionText = deleteToken
                ? `Delete Token (keep this private — it is shown only once):
${deleteToken}

To permanently delete this link later:
curl -X POST ${window.location.origin}/api/delete/${shortId} \\
  -H "Content-Type: application/json" \\
  -d '{"deleteToken":"${deleteToken}"}'
`
                : '';

            const content = `AntiScrape Protected Link
Generated: ${new Date().toLocaleString()}

Your Protected Link:
${fullUrl}

Original ${type === 'email' ? 'Email' : 'Phone Number'}:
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

Masked ${type === 'email' ? 'Email' : 'Phone'}:
${maskedValue}

HTML with Popup:
${popupCode}

---
Generated by AntiScrape (antiscrape.xyz)
`;
            const blob = new Blob([content], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `antiscrape-link-${shortId}.txt`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        });
    }
});

// ============================================================================
// SHARED HELPERS
// ============================================================================

function isValidEmail(email) {
    return typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Mirrors the server rule: 7-15 digits (E.164 allows at most 15). */
function isValidPhone(value) {
    const digits = String(value).replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
}

/** Build a display-only preview, e.g. k......@example.com or +1 555 *** ****. */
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
