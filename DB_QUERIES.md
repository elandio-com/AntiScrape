# Database Queries Reference

Run these queries in the Cloudflare D1 Console.

> **Timestamps are integers.** `links.created_at`, `analytics.timestamp` and
> `links.expires_at` all store unix seconds, so date functions need the
> `'unixepoch'` modifier: `date(created_at, 'unixepoch')`, not `DATE(created_at)`.
> The analytics table's time column is `timestamp`, not `created_at`.

## Operational Queries

### Which encryption keys must stay configured

Run before and after every key rotation. Every key ID listed must have a
matching environment variable or those links stop opening. See `ENV_SETUP.md`.

```sql
SELECT CASE WHEN instr(encrypted_data, '.') > 0
            THEN substr(encrypted_data, 1, instr(encrypted_data, '.') - 1)
            ELSE '(legacy)' END AS key_id,
       COUNT(*) AS links
FROM links
GROUP BY key_id;
```

### Rate limiter health

Rows are pruned automatically. A large or growing count means pruning is not
running or the site is under sustained load.

```sql
SELECT COUNT(*) AS rows,
       SUM(CASE WHEN expires_at < unixepoch() THEN 1 ELSE 0 END) AS expired
FROM rate_limits;
```

### Links with an expiry set

Empty unless `ttlDays` or `DEFAULT_TTL_DAYS` is in use.

```sql
SELECT id, type, datetime(expires_at, 'unixepoch') AS expires
FROM links
WHERE expires_at IS NOT NULL
ORDER BY expires_at;
```

### Links with no delete token

Created before the delete-token feature. Their owners cannot revoke them
themselves; removal requires an operator.

```sql
SELECT COUNT(*) AS unrevocable FROM links WHERE delete_token_hash IS NULL;
```

## Analytics Queries

### Total Links Generated
```sql
SELECT COUNT(*) AS total_links FROM links;
```

### Total Unlocks
```sql
SELECT COUNT(*) AS total_unlocks FROM analytics WHERE event_type = 'unlock';
```

### Analytics by Type
```sql
SELECT event_type, link_type, COUNT(*) AS count
FROM analytics
GROUP BY event_type, link_type
ORDER BY event_type, count DESC;
```

### Recent Activity (Last 100 Events)
```sql
SELECT event_type, link_type, datetime(timestamp, 'unixepoch') AS occurred_at
FROM analytics
ORDER BY timestamp DESC
LIMIT 100;
```

### Links Generated Today
```sql
SELECT COUNT(*) AS today_count
FROM links
WHERE date(created_at, 'unixepoch') = date('now');
```

### Links Generated This Month
```sql
SELECT COUNT(*) AS month_count
FROM links
WHERE strftime('%Y-%m', created_at, 'unixepoch') = strftime('%Y-%m', 'now');
```

### Daily Link Generation (Last 30 Days)
```sql
SELECT date(created_at, 'unixepoch') AS day, COUNT(*) AS links_created
FROM links
WHERE created_at >= unixepoch() - 30 * 86400
GROUP BY day
ORDER BY day DESC;
```

### Most Active Days
```sql
SELECT date(timestamp, 'unixepoch') AS day, COUNT(*) AS activity_count
FROM analytics
GROUP BY day
ORDER BY activity_count DESC
LIMIT 10;
```

## Link Queries

`encrypted_data` is deliberately excluded below — there is rarely a reason to
pull ciphertext into a console session.

### Look Up a Link by ID
```sql
SELECT id, type, datetime(created_at, 'unixepoch') AS created FROM links WHERE id = 'abc123xyz0';
```

### Most Recent Links (Last 50)
```sql
SELECT id, type, datetime(created_at, 'unixepoch') AS created
FROM links
ORDER BY created_at DESC
LIMIT 50;
```

### Count Links by Type
```sql
SELECT type, COUNT(*) AS count FROM links GROUP BY type;
```

## Maintenance Queries

> **These delete user data permanently and cannot be undone.** Links are
> intended to work indefinitely — people embed them on live websites — so treat
> any bulk `DELETE` against `links` as an incident-only action. Take a
> `wrangler d1 export` backup first.

### Delete a Specific Link (e.g. an abuse report or erasure request)
```sql
DELETE FROM links WHERE id = 'abc123xyz0';
```

### Purge Expired Links
Safe: only touches links that opted into an expiry. The API does this
automatically.
```sql
DELETE FROM links WHERE expires_at IS NOT NULL AND expires_at < unixepoch();
```

### Purge Stale Rate Limit Rows
Safe: these are transient counters, not user data.
```sql
DELETE FROM rate_limits WHERE expires_at < unixepoch();
```

### Trim Analytics Older Than a Year
Aggregate counters only, no personal data.
```sql
DELETE FROM analytics WHERE timestamp < unixepoch() - 365 * 86400;
```

### Delete All Links (DESTRUCTIVE — breaks every published link)
```sql
DELETE FROM links;
```

## Database Schema Reference

### links
- `id` (TEXT, PK) — short ID; 10 chars for new links, 6 for legacy ones
- `encrypted_data` (TEXT) — `<keyId>.<base64url(iv‖ciphertext)>`; no prefix on pre-rotation rows
- `type` (TEXT) — `email`, `phone`, `whatsapp`, or `telegram`
- `delete_token_hash` (TEXT, nullable) — SHA-256 hex of the delete token
- `expires_at` (INTEGER, nullable) — unix seconds; NULL means never expires
- `created_at` (INTEGER) — unix seconds

### analytics
- `id` (INTEGER, PK AUTOINCREMENT)
- `event_type` (TEXT) — `generate`, `unlock`, or `delete`
- `link_type` (TEXT)
- `timestamp` (INTEGER) — unix seconds

### rate_limits
- `key` (TEXT, PK) — `<scope>:<ip>:<window start ms>`
- `count` (INTEGER)
- `expires_at` (INTEGER) — unix seconds
