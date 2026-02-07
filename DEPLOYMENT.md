# AntiScrape - Production Deployment Guide

## Prerequisites
- GitHub repository connected to Cloudflare Pages
- Cloudflare account with Pages access
- Wrangler CLI installed (`npm install -g wrangler`)

## Step 1: Create Cloudflare D1 Database

The database is **already configured** in `wrangler.toml`:
```toml
database_name = "antiscrape-db"
database_id = "af85e386-8b2e-4ae6-9e1c-ea11a3cb09a9"
```

### Option A: Use Existing Database ID (Recommended)
If you already created the database with this ID, skip to Step 2.

### Option B: Create New Database
If you need to create a fresh database:

```bash
# 1. Login to Cloudflare
wrangler login

# 2. Create the D1 database
wrangler d1 create antiscrape-db

# 3. Copy the database_id from the output and update wrangler.toml

# 4. Run the schema
wrangler d1 execute antiscrape-db --remote --file=./schema.sql
```

## Step 2: Deploy to Cloudflare Pages

### Via GitHub (Recommended)

1. **Push to GitHub**:
   ```bash
   git add .
   git commit -m "Production ready"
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
# Deploy directly
wrangler pages deploy public --project-name antiscrape
```

## Step 3: Configure Custom Domain

1. Go to your Pages project → Custom domains
2. Click "Set up a custom domain"
3. Enter: `antiscrape.xyz`
4. Follow DNS instructions to add CNAME record

## Step 4: Verify Deployment

Test these URLs:
- ✅ `https://antiscrape.xyz` - Landing page
- ✅ `https://antiscrape.xyz/mailhider/` - Mail Hider
- ✅ `https://antiscrape.xyz/phonehider/` - Phone Hider
- ✅ Generate a link and test unlock at `/u/{id}`

## Troubleshooting

### Issue: "Link not found" errors
**Solution**: Ensure D1 database is bound to Pages project (Step 2.3)

### Issue: CAPTCHA not working
**Solution**: Verify Turnstile site key `0x4AAAAAACDcIoi8kcFbqv3G` is active in Cloudflare dashboard

### Issue: `/u/{id}` returns 404
**Solution**: The `_redirects` file should be deployed. Check it exists in `public/_redirects`

## Production Checklist

- [x] CAPTCHA keys switched to production
- [x] D1 database created and schema applied
- [x] D1 database bound to Pages project
- [x] Custom domain configured
- [x] All pages tested (landing, mail, phone, unlock)
- [x] Link generation tested
- [x] Link unlocking tested

## Security Notes

- ✅ Client-side encryption (AES-256)
- ✅ No plaintext data stored in database
- ✅ CAPTCHA protection on all forms
- ✅ Basic auth on analytics endpoint

## File Structure

```
public/
├── index.html          # Landing page
├── mail/index.html     # Mail Hider
├── phone/index.html    # Phone Hider
├── u/index.html        # Universal unlock page
├── success.html        # Success page
├── contact.html        # Contact page
├── site.js            # Main JavaScript
├── crypto.js          # Encryption utilities
└── _redirects         # Routing rules

functions/
├── api/[[route]].js   # API endpoints
└── _middleware.js     # Routing middleware

schema.sql             # Database schema
wrangler.toml          # Cloudflare configuration
```

## Next Steps

1. **Test thoroughly** on production
2. **Monitor usage** via D1 queries or Cloudflare Analytics

---

**Need help?** Contact: [contact page](https://antiscrape.xyz/contact.html)
