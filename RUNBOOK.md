# Runbook

Operational notes for AntiScrape.

## Post-deploy verification

Run these after every deploy. The first two catch failure modes that are silent
otherwise.

```bash
# 1. Rate limiting is live. Without the rate_limits table every request 500s.
wrangler d1 execute antiscrape-db --remote --command="SELECT COUNT(*) FROM rate_limits;"

# 2. Every encryption key still in use is configured. See ENV_SETUP.md.
wrangler d1 execute antiscrape-db --remote --command \
  "SELECT CASE WHEN instr(encrypted_data,'.')>0 \
     THEN substr(encrypted_data,1,instr(encrypted_data,'.')-1) \
     ELSE '(legacy)' END AS key_id, COUNT(*) AS links \
   FROM links GROUP BY key_id;"

# 3. Security headers are present on static pages.
curl -sI https://antiscrape.xyz/u/test | grep -iE "content-security-policy|cache-control|x-frame"

# 4. API responses are uncacheable.
curl -sI -X POST https://antiscrape.xyz/api/decrypt/aaaaaa | grep -i cache-control
```

Then, in a browser: create a link, unlock it, and open a link that existed
**before** the deploy.

## Quick Usage Checks (D1)

```bash
# Total links generated
wrangler d1 execute antiscrape-db --remote --command="SELECT COUNT(*) AS total_links FROM links;"

# Total unlocks
wrangler d1 execute antiscrape-db --remote --command="SELECT COUNT(*) AS total_unlocks FROM analytics WHERE event_type = 'unlock';"

# Total generates
wrangler d1 execute antiscrape-db --remote --command="SELECT COUNT(*) AS total_generates FROM analytics WHERE event_type = 'generate';"

# Generates by type
wrangler d1 execute antiscrape-db --remote --command="SELECT link_type, COUNT(*) AS count FROM analytics WHERE event_type = 'generate' GROUP BY link_type ORDER BY count DESC;"

# Unlocks by type
wrangler d1 execute antiscrape-db --remote --command="SELECT link_type, COUNT(*) AS count FROM analytics WHERE event_type = 'unlock' GROUP BY link_type ORDER BY count DESC;"

# Last 24h generates
wrangler d1 execute antiscrape-db --remote --command="SELECT COUNT(*) AS last_24h_generates FROM analytics WHERE event_type = 'generate' AND timestamp >= (unixepoch() - 86400);"

# Last 24h unlocks
wrangler d1 execute antiscrape-db --remote --command="SELECT COUNT(*) AS last_24h_unlocks FROM analytics WHERE event_type = 'unlock' AND timestamp >= (unixepoch() - 86400);"
```

## Smoke Checks

`captchaToken` must be a real Turnstile token, so these are easiest to run from
browser devtools on the live site. From a shell they return 403 unless you
supply a valid token.

```bash
# Create a link
curl -X POST https://antiscrape.xyz/api/create \
  -H "Content-Type: application/json" \
  -d '{"value":"test@example.com","type":"email","captchaToken":"YOUR_TOKEN"}'

# Unlock a link (replace {id})
curl -X POST https://antiscrape.xyz/api/decrypt/{id} \
  -H "Content-Type: application/json" \
  -d '{"captchaToken":"YOUR_TOKEN"}'

# Delete a link (no CAPTCHA; the token is the credential)
curl -X POST https://antiscrape.xyz/api/delete/{id} \
  -H "Content-Type: application/json" \
  -d '{"deleteToken":"YOUR_DELETE_TOKEN"}'
```

Verify rate limiting by firing 25 creates in a row; the last few should return
`429` with a `Retry-After` header.

## Troubleshooting

Client-facing errors are deliberately generic. **The real cause is in the
Workers logs** (`wrangler pages deployment tail`), not in the HTTP response.

| Symptom | Likely cause |
| --- | --- |
| `500` everywhere, log says `TURNSTILE_SECRET_KEY is not configured` | Secret missing for this environment. The API fails closed by design. Set it and redeploy. |
| `500` everywhere, log says `Encryption key not configured` | A key ID present in the database has no matching variable. Restore it — see `ENV_SETUP.md`. Do not rotate again until fixed. |
| `500` everywhere, log mentions `no such table: rate_limits` | Migration not applied. Run `migrations/0001_hardening.sql`. |
| `500` everywhere, log says `must decode to 32 bytes` | `ENCRYPTION_KEY` is not a base64-encoded 32-byte value. |
| `403 CAPTCHA verification failed` | Site key in `public/config.js` does not match `TURNSTILE_SECRET_KEY`, or the token was already used. Turnstile tokens are single-use. |
| `429 Rate limit exceeded` | Expected under load. Wait for `Retry-After`, or tune `RATE_LIMITS` in `functions/api/[[route]].js`. |
| `404 Link not found` on a link that should exist | Genuinely deleted, or expired via `ttlDays`. A missing encryption key returns `500`, not `404`. |
| CAPTCHA widget never appears | `config.js` failed to load, or loaded after the Turnstile script. It must stay in `<head>` before the Turnstile `<script>`. |

## Incident: a link stopped opening after a key rotation

1. Do **not** roll the key forward again.
2. Run the key audit query above to list every key ID in the database.
3. Restore the missing `ENCRYPTION_KEY_<id>` variable and redeploy.

Links are recoverable as long as the retired key material still exists
somewhere. If a key is genuinely lost, data encrypted under it is unrecoverable
— that is the design.
