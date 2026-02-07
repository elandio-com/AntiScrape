# Cloudflare Hardening Notes

Suggested rules to reduce abuse. These are optional and can be applied later.

## Rate Limiting (Recommended)

Create two rate limiting rules:

1. **Decrypt endpoint**
   - Expression: `http.request.uri.path starts_with "/api/decrypt/"`
   - Threshold: 10 requests per minute per IP
   - Action: Block or Managed Challenge

2. **Create endpoint**
   - Expression: `http.request.uri.path eq "/api/create"`
   - Threshold: 30 requests per minute per IP
   - Action: Managed Challenge

## Bot Protection (Optional)

- Enable Cloudflare Bot Fight Mode for the zone.
- Add a WAF rule to challenge high-risk bot scores on `/api/*` paths.

## Firewall Rules (Optional)

- Block data center ASNs on `/api/*` if you see abuse.
- Geo-block regions if you have persistent abuse from specific locations.

## Notes

- The worker already rate limits `/api/decrypt` in-memory. Cloudflare rules add a stronger, global layer.
- If you use Turnstile in the browser, prefer `Managed Challenge` over full block to allow legitimate users through.

