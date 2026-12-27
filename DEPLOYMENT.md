# AntiScrape - Production Deployment Guide

## Prerequisites
- GitHub repository connected to Cloudflare Pages
- Cloudflare account with Pages access
- Wrangler CLI installed (`npm install -g wrangler`)

## Step 1: Cloudflare D1 Database

The database is **already configured** in `wrangler.toml`:
```toml
database_name = "antiscrape-db"
database_id = "af85e386-8b2e-4ae6-9e1c-ea11a3cb09a9"
```

### Option A: Use the existing database

Apply the schema. It is idempotent — it only creates what is missing and never
drops anything, so this is safe to run against a live database:

```bash
wrangler d1 execute antiscrape-db --remote --file=./schema.sql
```

**Upgrading a database created before the hardening work?** Run the migration
first, which adds the delete-token, expiry and rate-limiting objects to the
existing tables:

```bash
wrangler d1 execute antiscrape-db --remote --file=./migrations/0001_hardening.sql
```

Existing links are preserved and keep working.

### Option B: Create a new database

```bash
wrangler login
wrangler d1 create antiscrape-db
# Copy the database_id from the output into wrangler.toml, then:
wrangler d1 execute antiscrape-db --remote --file=./schema.sql
```

> `schema.reset.sql` drops every table and permanently deletes all links. It is
> for local development only. Never point it at production.

## Step 2: Configure Environment Variables

**Do this before the first deploy.** The API fails closed without them.

In Pages → Settings → Environment variables, add as **encrypted** variables
(Secrets), for Production and Preview separately:

| Variable | Notes |
| --- | --- |
| `ENCRYPTION_KEY` | base64, exactly 32 bytes |
| `TURNSTILE_SECRET_KEY` | Missing value ⇒ every API request returns 500 |

Generate the key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Never set `ALLOW_INSECURE_NO_CAPTCHA` in production. Full reference, including
the key rotation procedure that keeps old links working: [`ENV_SETUP.md`](ENV_SETUP.md).

## Step 3: Deploy to Cloudflare Pages

### Via GitHub (Recommended)

1. **Push to GitHub**:
   ```bash
   git push origin main
   ```

2. **Configure Cloudflare Pages**:
   - Go to [Cloudflare Dashboard](https://dash.cloudflare.com) → Pages
   - Click "Create a project" → "Connect to Git"
   - Select your repository
   - **Build settings**:
     - Build command: (leave empty)
     - Build output directory: `public`
   - Click "Save and Deploy"

3. **Bind D1 Database**:
   - Go to your Pages project → Settings → Functions
   - Scroll to "D1 database bindings"
   - Click "Add binding"
     - Variable name: `DB`
     - D1 database: Select `antiscrape-db`
   - Click "Save"

4. **Redeploy** (if needed):
   - Go to Deployments → Click "Retry deployment" on latest

### Via Wrangler CLI

```bash
wrangler pages deploy public --project-name antiscrape
```

## Step 4: Configure Custom Domain

1. Go to your Pages project → Custom domains
2. Click "Set up a custom domain"
3. Enter: `antiscrape.xyz`
4. Follow DNS instructions to add the CNAME record

## Step 5: Verify Deployment

- `https://antiscrape.xyz` — landing page
- `https://antiscrape.xyz/mailhider/` — MailHider
- `https://antiscrape.xyz/phonehider/` — PhoneHider
- Generate a link, then unlock it at `/u/{id}`
- **Open a link created before this deploy** and confirm it still works

Then run the post-deploy checks in [`RUNBOOK.md`](RUNBOOK.md), which catch the
two failure modes that are otherwise silent (missing `rate_limits` table,
missing encryption key).

## Troubleshooting

See the troubleshooting table in [`RUNBOOK.md`](RUNBOOK.md). API errors are
generic by design; the real cause appears in `wrangler pages deployment tail`.

Quick hits:

- **"Link not found" on everything** — D1 not bound to the Pages project (Step 3.3).
- **`/u/{id}` returns 404** — `public/_redirects` missing from the deploy.
- **CAPTCHA fails** — the site key in `public/config.js` must belong to the same
  Cloudflare account as `TURNSTILE_SECRET_KEY`.

## Production Checklist

- [ ] Schema applied; migration run if upgrading an existing database
- [ ] `ENCRYPTION_KEY` and `TURNSTILE_SECRET_KEY` set as encrypted variables
- [ ] Every encryption key ID in use is configured (see `RUNBOOK.md` audit query)
- [ ] `ALLOW_INSECURE_NO_CAPTCHA` **not** set
- [ ] D1 database bound to Pages project
- [ ] Custom domain configured
- [ ] WAF rate limiting rules added (see `CLOUDFLARE_HARDENING.md`)
- [ ] Link generation, unlocking and deletion tested
- [ ] A pre-existing link still opens

## Security Notes

- Encryption is **server-side** AES-256-GCM; the key never reaches the browser.
- Only ciphertext is stored — no plaintext contact details in the database or logs.
- Turnstile CAPTCHA on create and unlock, enforced fail-closed.
- Rate limiting is stored in D1 so it holds across Cloudflare's isolates.
- API responses are `no-store` and carry generic error messages.

## File Structure

```
public/
├── index.html              # Landing page
├── mailhider/index.html    # Hide an email
├── phonehider/index.html   # Hide a phone number
├── u/index.html            # Universal unlock page
├── success.html            # Success page
├── contact.html            # Contact page
├── config.js               # Public front-end config (Turnstile site key)
├── site.js                 # Main JavaScript
├── foil.js                 # Scratch-off foil and line patterns
├── styles.css              # All styles (no build step)
├── _headers                # Security headers / CSP
└── _redirects              # Routing rules

functions/
├── api/[[route]].js        # API endpoints
└── _middleware.js          # Routing middleware

migrations/0001_hardening.sql  # Upgrade for pre-hardening databases
schema.sql                     # Idempotent schema (safe on production)
schema.reset.sql               # DESTRUCTIVE rebuild (local only)
wrangler.toml                  # Cloudflare configuration
```

## Next Steps

1. **Test thoroughly** on production
2. **Monitor usage** via the queries in `DB_QUERIES.md` or Cloudflare Analytics

---

**Need help?** Contact: [contact page](https://antiscrape.xyz/contact)
