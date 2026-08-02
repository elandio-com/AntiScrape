# Cloudflare Hardening Notes

Dashboard-side controls that complement the application's own defences.

## Rate Limiting (strongly recommended)

The API rate limits in D1, which works correctly across Cloudflare's isolates
but only *after* a request has already reached the Function — it still costs an
invocation and a database write per attempt. WAF rate limiting rejects abuse at
the edge, before any of that. Treat it as the outer layer, not a substitute.

Create two rate limiting rules:

1. **Decrypt endpoint**
   - Expression: `http.request.uri.path starts_with "/api/decrypt/"`
   - Threshold: 30 requests per minute per IP
   - Action: Managed Challenge

2. **Create endpoint**
   - Expression: `http.request.uri.path eq "/api/create"`
   - Threshold: 60 requests per minute per IP
   - Action: Managed Challenge

Set the WAF thresholds *above* the application limits (10/min decrypt, 20/min
create, in `functions/api/[[route]].js`). The app should be what normally
answers a legitimate user who is simply going too fast — with a clean `429` and
a `Retry-After` — while the WAF catches volumetric abuse.

## Bot Protection

- Enable Bot Fight Mode for the zone.
- Add a WAF rule to challenge high bot scores on `/api/*`.

Note that `/api/decrypt/:id` is the endpoint an ID-enumeration attack would
target. Turnstile is the primary defence; bot scoring is a useful second signal.

## Firewall Rules (optional)

- Challenge or block data centre ASNs on `/api/*` if you see abuse. Prefer
  Managed Challenge over an outright block — the unlock page is meant to be
  reachable by anyone your users share a link with, including from VPNs.
- Geo-blocking is a last resort for the same reason.

## Caching

Never cache `/api/*` or `/u/*`. The API sets `Cache-Control: no-store` itself
and `public/_headers` does the same for `/u/*`, but a Cache Rule that overrides
origin headers on those paths would expose decrypted contact details to other
visitors. If you add Cache Rules, exclude both paths explicitly.

## Secrets

Store `ENCRYPTION_KEY`, any `ENCRYPTION_KEY_*` variables, and
`TURNSTILE_SECRET_KEY` as **encrypted** environment variables (Secrets), not
plaintext ones. Retired encryption keys must be kept indefinitely — deleting one
permanently breaks every link created under it. See `ENV_SETUP.md`.

## Observability

- `wrangler pages deployment tail` surfaces the detailed errors that the API
  deliberately does not return to clients.
- Worth alerting on: repeated `Encryption key not configured` (a rotation went
  wrong) and `no such table: rate_limits` (a migration was missed).
