# AntiScrape (MailHider / PhoneHider)

AntiScrape helps you protect contact info from bots and scrapers by generating short links that reveal email or phone numbers only after a user completes a CAPTCHA. Encrypted data is stored server‑side using AES‑256‑GCM.

## Features

- Generate protected email and phone links
- Server‑side AES‑256‑GCM encryption
- Cloudflare Turnstile CAPTCHA on create + unlock
- D1 storage for encrypted data + basic analytics
- Rate limiting on unlocks

## Tech Stack

- Cloudflare Pages + Functions
- Cloudflare D1 (SQLite)
- Static frontend (Tailwind via CDN)

## Repo Layout

- `public/` — Static site and assets
- `functions/` — Cloudflare Pages Functions (API)
- `schema.sql` — D1 schema
- `wrangler.toml` — Cloudflare config

## Setup

### 1) Install dependencies

```bash
npm install
```

### 2) Configure env vars

Create `.dev.vars`:

```bash
ENCRYPTION_KEY=your_base64_key_here
TURNSTILE_SECRET_KEY=your_turnstile_secret
```

Generate a key:

```bash
node -e "console.log(crypto.randomBytes(32).toString('base64'))"
```

### 3) Apply D1 schema

```bash
wrangler d1 execute antiscrape-db --file=./schema.sql
```

### 4) Run locally

```bash
npx wrangler pages dev public --port 8788
```

Open:

```text
http://localhost:8788
```

## API Endpoints

- `POST /api/create` — Create a protected link
- `POST /api/decrypt/:id` — Unlock and return the original value

## Testing

No automated tests are configured yet.

Manual smoke checks are in `RUNBOOK.md`.

## Deployment

See `DEPLOYMENT.md` and `ENV_SETUP.md`.

## License

Add a license before publishing publicly.
