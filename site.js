const CAPTCHA_REQUIRED = true; // Set to true to require CAPTCHA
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

    // --- Index Page Logic ---
    const emailForm = document.getElementById('emailForm');
    if (emailForm) {
        // Accordion Functionality
        document.querySelectorAll('.faq-toggle').forEach(button => {
            button.addEventListener('click', () => {
                const content = button.nextElementSibling;
                const icon = button.querySelector('.faq-icon');
                const isOpen = content.style.maxHeight && content.style.maxHeight !== '0px';

                // Close all other FAQs
                document.querySelectorAll('.faq-content').forEach(item => {
                    if (item !== content) {
                        item.style.maxHeight = '0px';
                        item.previousElementSibling.querySelector('.faq-icon').style.transform = 'rotate(0deg)';
                    }
                });

                // Toggle current FAQ
                if (isOpen) {
                    content.style.maxHeight = '0px';
                    icon.style.transform = 'rotate(0deg)';
                } else {
                    content.style.maxHeight = content.scrollHeight + 'px';
                    icon.style.transform = 'rotate(180deg)';
                }
            });
        });

        // Form Submission
        const emailInput = document.getElementById('emailInput');
        const emailError = document.getElementById('emailError');
        const loadingIndicator = document.getElementById('loadingIndicator');

        emailForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const email = emailInput.value.trim();

            if (!isValidEmail(email)) {
                emailError.classList.remove('hidden');
                emailInput.classList.add('border-red-500');
                return;
            }

            emailError.classList.add('hidden');
            emailInput.classList.remove('border-red-500');

            // CAPTCHA Validation (only if required)
            if (CAPTCHA_REQUIRED && !turnstileToken) {
                showErrorModal('Please complete the CAPTCHA verification above before generating your protected link.');
                return;
            }

            // Show loading
            emailForm.classList.add('hidden');
            loadingIndicator.classList.remove('hidden');

            try {
                const encryptedData = await encryptEmail(email);
                sessionStorage.setItem('encryptedEmail', encryptedData);
                sessionStorage.setItem('originalEmail', email);
                window.location.href = 'success.html';
            } catch (error) {
                showErrorModal('Error generating link: ' + error.message);
                loadingIndicator.classList.add('hidden');
                emailForm.classList.remove('hidden');
            }
        });

        emailInput.addEventListener('input', () => {
            if (emailInput.value && !isValidEmail(emailInput.value)) {
                emailError.classList.remove('hidden');
                emailInput.classList.add('border-red-500');
            } else {
                emailError.classList.add('hidden');
                emailInput.classList.remove('border-red-500');
            }
        });
    }

    // --- Unlock Page Logic ---
    const loadingSection = document.getElementById('loadingSection');
    if (loadingSection) {
        const captchaSection = document.getElementById('captchaSection');
        const successSection = document.getElementById('successSection');
        const errorSection = document.getElementById('errorSection');
        const decryptedEmail = document.getElementById('decryptedEmail');
        const errorMessage = document.getElementById('errorMessage');
        const unlockBtn = document.getElementById('unlockBtn');
        const copyEmailBtn = document.getElementById('copyEmailBtn');
        let encryptedData = null;

        function showError(message) {
            errorMessage.textContent = message;
            loadingSection.classList.add('hidden');
            captchaSection.classList.add('hidden');
            errorSection.classList.remove('hidden');
        }

        async function unlockEmail() {
            try {
                captchaSection.classList.add('hidden');
                loadingSection.classList.remove('hidden');

                const email = await decryptEmail(encryptedData);

                decryptedEmail.textContent = email;
                loadingSection.classList.add('hidden');
                successSection.classList.remove('hidden');

            } catch (error) {
                showError(error.message);
            }
        }

        async function init() {
            const queryString = window.location.search.substring(1);

            if (!queryString) {
                showError('No encrypted data found in the link.');
                return;
            }

            encryptedData = queryString;

            if (CAPTCHA_REQUIRED) {
                loadingSection.classList.add('hidden');
                captchaSection.classList.remove('hidden');
            } else {
                await unlockEmail();
            }
        }

        if (unlockBtn) {
            unlockBtn.addEventListener('click', async () => {
                if (CAPTCHA_REQUIRED && !turnstileToken) {
                    showErrorModal('Please complete the CAPTCHA verification above before unlocking the email.');
                    return;
                }
                await unlockEmail();
            });
        }

        if (copyEmailBtn) {
            copyEmailBtn.addEventListener('click', async () => {
                const email = decryptedEmail.textContent;
                try {
                    await navigator.clipboard.writeText(email);
                    const originalText = copyEmailBtn.innerHTML;
                    copyEmailBtn.innerHTML = `
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Copied!
                    `;
                    setTimeout(() => {
                        copyEmailBtn.innerHTML = originalText;
                    }, 2000);
                } catch (error) {
                    showErrorModal('Failed to copy email. Please copy manually: ' + email);
                }
            });
        }

        // Hide CAPTCHA container if not required
        if (!CAPTCHA_REQUIRED) {
            const container = document.getElementById('captchaContainer');
            if (container) container.style.display = 'none';
        }

        // Initialize
        init();
    }

    // --- Success Page Logic ---
    const generatedLink = document.getElementById('generatedLink');
    if (generatedLink) {
        const encryptedData = sessionStorage.getItem('encryptedEmail');
        const originalEmail = sessionStorage.getItem('originalEmail');

        if (!encryptedData || !originalEmail) {
            window.location.href = 'index.html';
            return;
        }

        const baseUrl = getBaseUrl();
        const unlockUrl = `${baseUrl}/e/?${encryptedData}`;
        const maskedEmailText = maskEmail(originalEmail);

        generatedLink.textContent = unlockUrl;

        const example1TextContent = `Find my email here: ${unlockUrl}`;
        const example1HtmlContent = generateHtmlCode(unlockUrl);

        document.getElementById('example1Text').textContent = example1TextContent;
        document.getElementById('example1Html').textContent = example1HtmlContent;

        const example2HtmlContent = generatePopupCode(unlockUrl, maskedEmailText);

        document.getElementById('maskedEmail').textContent = maskedEmailText;
        document.getElementById('example2Html').textContent = example2HtmlContent;

        // Download functionality
        const downloadBtn = document.getElementById('downloadBtn');
        if (downloadBtn) {
            downloadBtn.addEventListener('click', function () {
                const fileContent = `MAIL HIDER - PROTECTED LINK
================================

Your Protected Link:
${unlockUrl}

Original Email: ${originalEmail}
Masked Email: ${maskedEmailText}
Generated: ${new Date().toLocaleString()}

================================
HOW TO USE THIS LINK
================================

1. SHARE THE LINK
   Copy the protected link above and share it anywhere instead of your email address.
   
2. DIRECT LINK EXAMPLE
   ${example1TextContent}

3. HTML CODE EXAMPLE
   ${example1HtmlContent}

4. POPUP WINDOW EXAMPLE
   ${example2HtmlContent}

================================
IMPORTANT NOTES
================================

• This link will always work as long as you keep this file
• Bots and email scrapers cannot read the encrypted link
• Your email is protected with 100% anonymity
• No data is stored on any server - everything is client-side

Generated by Mail Hider (mailhider.xyz)
`;
                const blob = new Blob([fileContent], { type: 'text/plain' });
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `mailhider-${originalEmail.split('@')[0]}-${Date.now()}.txt`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                window.URL.revokeObjectURL(url);

                const originalText = this.innerHTML;
                this.innerHTML = `
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                    Downloaded!
                `;
                setTimeout(() => {
                    this.innerHTML = originalText;
                }, 2000);
            });
        }

        // Copy functionality
        const copyLinkBtn = document.getElementById('copyLinkBtn');
        if (copyLinkBtn) {
            copyLinkBtn.addEventListener('click', async function () {
                await copyToClipboard(unlockUrl, this);
            });
        }

        document.querySelectorAll('.copy-btn').forEach(btn => {
            btn.addEventListener('click', async function () {
                const targetId = this.getAttribute('data-copy');
                const text = document.getElementById(targetId).textContent;
                await copyToClipboard(text, this);
            });
        });

        async function copyToClipboard(text, button) {
            try {
                await navigator.clipboard.writeText(text);
                const originalText = button.innerHTML;
                button.innerHTML = button.id === 'copyLinkBtn'
                    ? `<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" /></svg> Copied!`
                    : 'Copied! ✓';
                setTimeout(() => {
                    button.innerHTML = originalText;
                }, 2000);
            } catch (error) {
                alert('Failed to copy. Please copy manually.');
            }
        }
    }
});
