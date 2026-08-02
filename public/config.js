/**
 * AntiScrape front-end configuration.
 *
 * Loaded synchronously in <head>, before the Turnstile script, so that the
 * onload callback is guaranteed to exist by the time Turnstile calls it.
 *
 * FORKING THIS PROJECT? Replace turnstileSiteKey with the site key from your
 * own Cloudflare Turnstile widget, and set the matching TURNSTILE_SECRET_KEY
 * secret on your deployment. Tokens minted for one site key will not validate
 * against another account's secret. Site keys are public by design — it is the
 * secret key that must never be committed.
 */
window.ANTISCRAPE_CONFIG = {
    turnstileSiteKey: '0x4AAAAAACDcIoi8kcFbqv3G'
};

// Turnstile is loaded with render=explicit. It may finish loading either before
// or after site.js runs, so both orders are handled: this callback records that
// Turnstile is ready and renders immediately if site.js has already registered.
window.__turnstileReady = false;
window.onloadTurnstileCallback = function () {
    window.__turnstileReady = true;
    if (typeof window.__renderTurnstileWidgets === 'function') {
        window.__renderTurnstileWidgets();
    }
};
