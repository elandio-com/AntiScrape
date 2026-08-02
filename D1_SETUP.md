# Cloudflare D1 Database Setup Guide

## Quick Setup (3 Steps)

### Step 1: Login to Cloudflare
```bash
wrangler login
```
This will open your browser to authenticate.

### Step 2: Create the D1 Database
```bash
wrangler d1 create antiscrape-db
```

**Output will look like**:
```
✅ Successfully created DB 'antiscrape-db'!

[[d1_databases]]
binding = "DB"
database_name = "antiscrape-db"
database_id = "af85e386-8b2e-4ae6-9e1c-ea11a3cb09a9"
```

**Important**: The `database_id` in the output should match what's in your `wrangler.toml` file. If it's different, update `wrangler.toml` with the new ID.

### Step 3: Apply the Schema
```bash
wrangler d1 execute antiscrape-db --remote --file=./schema.sql
```

**Output**:
```
🌀 Executing on remote database antiscrape-db (af85e386-8b2e-4ae6-9e1c-ea11a3cb09a9):
🌀 To execute on your local development database, pass the --local flag to 'wrangler d1 execute'
🚣 Executed 2 commands in 0.123ms
```

---

## Verify Database Setup

### Check Tables
```bash
wrangler d1 execute antiscrape-db --remote --command="SELECT name FROM sqlite_master WHERE type='table'"
```

**Expected output**:
```
┌───────────┐
│ name      │
├───────────┤
│ links     │
│ analytics │
└───────────┘
```

### Check Schema
```bash
wrangler d1 execute antiscrape-db --remote --command="PRAGMA table_info(links)"
```

**Expected output**:
```
┌─────┬───────────────────┬──────────┬─────────┬─────────────────────┬────┐
│ cid │ name              │ type     │ notnull │ dflt_value          │ pk │
├─────┼───────────────────┼──────────┼─────────┼─────────────────────┼────┤
│ 0   │ id                │ TEXT     │ 0       │                     │ 1  │
│ 1   │ encrypted_data    │ TEXT     │ 1       │                     │ 0  │
│ 2   │ type              │ TEXT     │ 1       │                     │ 0  │
│ 3   │ delete_token_hash │ TEXT     │ 0       │                     │ 0  │
│ 4   │ expires_at        │ INTEGER  │ 0       │                     │ 0  │
│ 5   │ created_at        │ INTEGER  │ 0       │ (unixepoch())       │ 0  │
└─────┴───────────────────┴──────────┴─────────┴─────────────────────┴────┘
```

If `delete_token_hash` and `expires_at` are missing, the database predates the
hardening work — apply `migrations/0001_hardening.sql`. There should also be a
third table, `rate_limits`; without it every API request returns 500.

---

## Bind Database to Cloudflare Pages

### Option 1: Via Dashboard (Recommended)

1. Go to [Cloudflare Dashboard](https://dash.cloudflare.com)
2. Navigate to **Pages** → Your project (antiscrape)
3. Go to **Settings** → **Functions**
4. Scroll to **D1 database bindings**
5. Click **Add binding**
6. Fill in:
   - **Variable name**: `DB`
   - **D1 database**: Select `antiscrape-db`
7. Click **Save**
8. **Redeploy** your project (go to Deployments → Retry deployment)

### Option 2: Via wrangler.toml (Already Done)

Your `wrangler.toml` already has the binding:
```toml
[[d1_databases]]
binding = "DB"
database_name = "antiscrape-db"
database_id = "af85e386-8b2e-4ae6-9e1c-ea11a3cb09a9"
```

This works for local development. For production, you still need to bind via the dashboard (Option 1).

---

## Test Database

### Insert Test Data
```bash
wrangler d1 execute antiscrape-db --remote --command="INSERT INTO links (id, encrypted_data, type) VALUES ('test1', 'encrypted123', 'email')"
```

### Query Test Data
```bash
wrangler d1 execute antiscrape-db --remote --command="SELECT * FROM links"
```

### Check Analytics
```bash
wrangler d1 execute antiscrape-db --remote --command="SELECT * FROM analytics"
```

### Delete Test Data
```bash
wrangler d1 execute antiscrape-db --remote --command="DELETE FROM links WHERE id='test1'"
```

---

## Troubleshooting

### Error: "Database not found"
**Solution**: Make sure you created the database and the ID in `wrangler.toml` matches.

### Error: "Table already exists"
**Solution**: You should not see this — `schema.sql` uses `CREATE TABLE IF NOT
EXISTS` throughout and is safe to re-run against a live database. If you do see
it, you are running `schema.reset.sql`, which drops everything.

> **Never drop tables on `--remote` to "fix" a schema error.** That permanently
> deletes every protected link, including ones already published on other
> people's websites. Re-running `schema.sql` is always the correct move; to add
> columns to an older database use `migrations/0001_hardening.sql`.

### Error: "Binding 'DB' not found"
**Solution**: 
1. Check Cloudflare Pages → Settings → Functions → D1 bindings
2. Ensure `DB` is bound to `antiscrape-db`
3. Redeploy the project

### Local vs Remote
- `--local`: Uses local SQLite database (for development)
- `--remote`: Uses Cloudflare D1 (for production)

---

## Production Checklist

- [ ] Created D1 database with `wrangler d1 create`
- [ ] Applied schema with `wrangler d1 execute --remote --file=./schema.sql`
- [ ] Verified tables exist
- [ ] Bound database to Pages project in dashboard
- [ ] Redeployed Pages project
- [ ] Tested API endpoints work

---

## Useful Commands

```bash
# List all databases
wrangler d1 list

# Delete database (careful!)
wrangler d1 delete antiscrape-db

# Execute SQL query
wrangler d1 execute antiscrape-db --remote --command="YOUR SQL HERE"

# Execute SQL file
wrangler d1 execute antiscrape-db --remote --file=./your-file.sql

# View database info
wrangler d1 info antiscrape-db
```

---

## Next Steps

After database setup:
1. Set environment variables (`ENCRYPTION_KEY`)
2. Deploy to Cloudflare Pages
3. Test the full application flow

Done! Your D1 database is ready for production. 🚀
