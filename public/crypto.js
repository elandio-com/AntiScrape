/**
 * MailHide Crypto Utilities
 * Client-side encryption/decryption using Web Crypto API (AES-GCM)
 */

// ============================================================================
// CONFIGURATION - MODIFY THIS SECTION
// ============================================================================

/**
 * ENCRYPTION KEY (HARDCODED)
 * 
 * ⚠️ SECURITY NOTE: This key is visible in the source code. Anyone with access
 * to this file can decrypt emails. For production use, consider:
 * 1. Password-based encryption where users provide their own key
 * 2. Server-side key management (requires backend)
 * 3. Environment-specific keys
 * 
 * To generate a new key, run this in browser console:
 * crypto.getRandomValues(new Uint8Array(32)).join(',')
 */
const ENCRYPTION_KEY_BYTES = new Uint8Array([
  147, 89, 234, 12, 45, 178, 223, 91, 34, 156, 78, 201, 145, 67, 189, 234,
  98, 123, 45, 167, 89, 234, 12, 78, 145, 201, 67, 189, 234, 98, 123, 45
]);

// ============================================================================
// ENCRYPTION/DECRYPTION FUNCTIONS
// ============================================================================

/**
 * Import the encryption key for use with Web Crypto API
 * @returns {Promise<CryptoKey>} The imported AES-GCM key
 */
async function getEncryptionKey() {
  return await crypto.subtle.importKey(
    'raw',
    ENCRYPTION_KEY_BYTES,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt an email address
 * @param {string} email - The email address to encrypt
 * @returns {Promise<string>} Base64 URL-safe encoded encrypted payload
 */
async function encryptEmail(email) {
  try {
    const key = await getEncryptionKey();

    // Generate a random initialization vector (IV)
    const iv = crypto.getRandomValues(new Uint8Array(12));

    // Encode the email as bytes
    const encoder = new TextEncoder();
    const emailBytes = encoder.encode(email);

    // Encrypt the email
    const encryptedBytes = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      emailBytes
    );

    // Combine IV and encrypted data
    const combined = new Uint8Array(iv.length + encryptedBytes.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(encryptedBytes), iv.length);

    // Convert to base64 URL-safe format
    return arrayBufferToBase64Url(combined);
  } catch (error) {
    console.error('Encryption error:', error);
    throw new Error('Failed to encrypt email');
  }
}

/**
 * Decrypt an email address
 * @param {string} encryptedData - Base64 URL-safe encoded encrypted payload
 * @returns {Promise<string>} The decrypted email address
 */
async function decryptEmail(encryptedData) {
  try {
    const key = await getEncryptionKey();

    // Decode from base64 URL-safe format
    const combined = base64UrlToArrayBuffer(encryptedData);

    // Extract IV and encrypted data
    const iv = combined.slice(0, 12);
    const encryptedBytes = combined.slice(12);

    // Decrypt the email
    const decryptedBytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      encryptedBytes
    );

    // Decode bytes to string
    const decoder = new TextDecoder();
    return decoder.decode(decryptedBytes);
  } catch (error) {
    console.error('Decryption error:', error);
    throw new Error('Failed to decrypt email. The link may be invalid or corrupted.');
  }
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Convert ArrayBuffer to Base64 URL-safe string
 * @param {Uint8Array} buffer - The buffer to convert
 * @returns {string} Base64 URL-safe encoded string
 */
function arrayBufferToBase64Url(buffer) {
  const base64 = btoa(String.fromCharCode(...buffer));
  return base64
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Convert Base64 URL-safe string to ArrayBuffer
 * @param {string} base64Url - The base64 URL-safe string
 * @returns {Uint8Array} The decoded buffer
 */
function base64UrlToArrayBuffer(base64Url) {
  // Convert URL-safe base64 back to standard base64
  let base64 = base64Url
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  // Add padding if needed
  while (base64.length % 4) {
    base64 += '=';
  }

  // Decode base64 to binary string
  const binaryString = atob(base64);

  // Convert binary string to Uint8Array
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  return bytes;
}

/**
 * Validate email format
 * @param {string} email - The email to validate
 * @returns {boolean} True if valid email format
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Mask email address for display (show first character and domain)
 * @param {string} email - The email to mask
 * @returns {string} Masked email (e.g., "h......@live.in")
 */
function maskEmail(email) {
  if (!email || !email.includes('@')) {
    return email;
  }

  const [localPart, domain] = email.split('@');
  const firstChar = localPart.charAt(0);
  const maskedLocal = firstChar + '......';

  return `${maskedLocal}@${domain}`;
}

/**
 * Generate popup window code for embedding
 * @param {string} unlockUrl - The unlock URL
 * @param {string} maskedEmail - The masked email to display
 * @returns {string} HTML code for popup window
 */
function generatePopupCode(unlockUrl, maskedEmail) {
  return `<a href="${unlockUrl}" onclick="popup=window.open('${unlockUrl}','mailhidepopup','width=580,height=635'); return false;">${maskedEmail}</a>`;
}

/**
 * Generate HTML anchor tag code
 * @param {string} unlockUrl - The unlock URL
 * @returns {string} HTML anchor tag code
 */
function generateHtmlCode(unlockUrl) {
  return `<a target="_blank" href="${unlockUrl}">${unlockUrl}</a>`;
}

/**
 * Get base URL for the application
 * @returns {string} Base URL without trailing slash
 */
function getBaseUrl() {
  const origin = window.location.origin;
  const pathname = window.location.pathname;

  // Remove index.html, success.html, index, or success from path if present
  const basePath = pathname.replace(/\/(index|success)(\.html)?\/?$/, '');

  return origin + basePath;
}

