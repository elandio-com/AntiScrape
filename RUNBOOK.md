# Runbook

Operational notes for AntiScrape.

## Quick Usage Checks (D1)

Use Cloudflare D1 remote queries:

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

```bash
# Create a link
curl -X POST https://antiscrape.xyz/api/create \
  -H "Content-Type: application/json" \
  -d '{"value":"test@example.com","type":"email","captchaToken":"YOUR_TOKEN"}'

# Unlock a link (replace {id})
curl -X POST https://antiscrape.xyz/api/decrypt/{id} \
  -H "Content-Type: application/json" \
  -d '{"captchaToken":"YOUR_TOKEN"}'
```

## Troubleshooting

- `{"error":"ENCRYPTION_KEY environment variable not set"}`
  - Set `ENCRYPTION_KEY` in Cloudflare Pages environment variables and redeploy.
- `{"error":"CAPTCHA verification failed"}`
  - Ensure Turnstile site/secret keys are correct and in the correct environment.
- `{"error":"Rate limit exceeded"}`
  - Wait 60 seconds. Consider tuning limits or adding Cloudflare rate limiting rules.

