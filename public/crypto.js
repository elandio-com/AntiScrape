/**
 * AntiScrape Crypto Utilities
 * 
 * NOTE: Encryption is now handled SERVER-SIDE for security.
 * The encryption key is stored securely in environment variables.
 * 
 * This file contains utility functions for client-side operations only.
 */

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

