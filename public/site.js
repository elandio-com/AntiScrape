const CAPTCHA_REQUIRED = !window.location.hostname.includes('localhost') && !window.location.hostname.includes('127.0.0.1'); // Disable on localhost
let turnstileToken = null;

// Global callback for Turnstile
function onTurnstileSuccess(token) {
    turnstileToken = token;
    console.log('Turnstile CAPTCHA completed');
}

document.addEventListener('DOMContentLoaded', async () => {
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
            const inputField = document.getElementById('inputField');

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
                if (value.length < 7) {
                    errorMsg.classList.remove('hidden');
                    inputField.classList.add('border-red-500');
                    return;
                }
            }

            // Validation
            let isValid = false;
            if (type === 'email') {
                isValid = isValidEmail(value);
            } else {
                isValid = value.length >= 7; // Already sanitized
            }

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
                // 1. Encrypt server-side (include CAPTCHA token)
                const encryptResponse = await fetch('/api/encrypt', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        value,
                        captchaToken: turnstileToken
                    })
                });

                if (!encryptResponse.ok) {
                    const error = await encryptResponse.json();
                    throw new Error(error.error || 'Encryption failed');
                }

                const { encryptedData } = await encryptResponse.json();

                // 2. Create link (include CAPTCHA token)
                const finalType = type === 'phone' ? phoneMode : 'email';
                const response = await fetch('/api/create', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        encryptedData,
                        type: finalType,
                        captchaToken: turnstileToken
                    })
                });

                if (!response.ok) throw new Error('API Error');
                const { id } = await response.json();

                // 3. Redirect to success
                sessionStorage.setItem('shortId', id);
                sessionStorage.setItem('originalValue', value);
                sessionStorage.setItem('type', finalType);
                window.location.href = '/success.html';

            } catch (error) {
                showErrorModal('Error generating link: ' + error.message);
                loadingIndicator.classList.add('hidden');
                generatorForm.classList.remove('hidden');
            }
        });

        // Real-time validation
        inputField.addEventListener('input', () => {
            const value = inputField.value.trim();
            let isValid = false;
            if (type === 'email') {
                isValid = isValidEmail(value);
            } else {
                isValid = value.length >= 7;
            }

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

        console.log('Unlock page - shortId:', shortId);

        if (!shortId) {
            document.getElementById('captchaSection').classList.add('hidden');
            document.getElementById('errorSection').classList.remove('hidden');
            document.getElementById('errorMessage').textContent = 'Invalid Link';
            return;
        }

        // Hide CAPTCHA if not required (localhost)
        if (!CAPTCHA_REQUIRED) {
            const captchaWidget = document.querySelector('.cf-turnstile');
            if (captchaWidget) {
                captchaWidget.style.display = 'none';
            }
        }

        const unlockBtn = document.getElementById('unlockBtn');

        unlockBtn.addEventListener('click', async () => {
            console.log('Unlock button clicked, CAPTCHA_REQUIRED:', CAPTCHA_REQUIRED, 'turnstileToken:', turnstileToken);

            if (CAPTCHA_REQUIRED && !turnstileToken) {
                showErrorModal('Please complete the CAPTCHA verification.');
                return;
            }

            document.getElementById('captchaSection').classList.add('hidden');
            document.getElementById('loadingSection').classList.remove('hidden');

            try {
                // Decrypt server-side
                console.log('Decrypting via API:', `/api/decrypt/${shortId}`);
                const response = await fetch(`/api/decrypt/${shortId}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' }
                });

                if (!response.ok) {
                    const error = await response.json();
                    throw new Error(error.error || 'Failed to decrypt');
                }

                const { value, type } = await response.json();
                console.log('Decrypted value:', value, 'Type:', type);

                // Show Result
                document.getElementById('loadingSection').classList.add('hidden');
                const successSection = document.getElementById('successSection');
                successSection.classList.remove('hidden');

                const resultDisplay = document.getElementById('resultDisplay');
                resultDisplay.textContent = value;

                // Configure Action Button
                const actionBtn = document.getElementById('actionBtn');
                const actionIcon = document.getElementById('actionIcon');
                const actionText = document.getElementById('actionText');

                if (type === 'whatsapp') {
                    actionText.textContent = 'Open WhatsApp';
                    actionBtn.onclick = () => window.open(`https://wa.me/${value.replace(/\D/g, '')}`, '_blank');
                } else if (type === 'telegram') {
                    actionText.textContent = 'Open Telegram';
                    actionBtn.onclick = () => window.open(`https://t.me/${value.replace(/\D/g, '')}`, '_blank');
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
                console.error('Unlock error:', error);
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

        if (!shortId) {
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

        // Generate masked value (e.g., k......@example.com or +1 555 *** ****) 
        function maskValue(value, type) {
            if (type === 'email') {
                const [local, domain] = value.split('@');
                return `${local[0]}......@${domain}`;
            } else {
                // Phone masking
                const digits = value.replace(/\D/g, '');
                if (digits.length > 6) {
                    return value.substring(0, value.length - 6) + ' *** ****';
                }
                return '*** ****';
            }
        }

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
            const content = `AntiScrape Protected Link
Generated: ${new Date().toLocaleString()}

Your Protected Link:
${fullUrl}

Original ${type === 'email' ? 'Email' : 'Phone Number'}:
${originalValue}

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

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
