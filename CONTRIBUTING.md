# Contributing

Thanks for your interest in contributing to AntiScrape.

## License and sign-off

AntiScrape is licensed under the **GNU AGPL v3 or later**. By submitting a pull
request you agree that your contribution is licensed under the same terms.

Sign your commits off with the [Developer Certificate of
Origin](https://developercertificate.org/):

```bash
git commit -s -m "Your message"
```

That adds a `Signed-off-by:` line certifying you wrote the patch or otherwise
have the right to submit it under the AGPL.

## Getting Started

1. Fork the repo and create your branch from `main`.
2. Install dependencies:

```bash
npm install
```

3. Create `.dev.vars`:

```bash
ENCRYPTION_KEY=your_base64_key_here
ALLOW_INSECURE_NO_CAPTCHA=true
```

Generate a key with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

4. Create the local database:

```bash
npx wrangler d1 execute antiscrape-db --local --file=./schema.sql
```

5. Start local dev:

```bash
npx wrangler pages dev public --port 8788
```

## Turnstile keys

`public/config.js` contains the **site** key for the hosted deployment at
antiscrape.xyz. Site keys are public, but they are bound to a specific
Cloudflare account and domain — tokens minted with this one will not validate
against your own `TURNSTILE_SECRET_KEY`.

For a fork or your own deployment, replace `turnstileSiteKey` in
`public/config.js` with your own, and set the matching secret on your
deployment. To exercise the real CAPTCHA path locally, use Cloudflare's
published test pair: site key `1x00000000000000000000AA` with secret
`1x0000000000000000000000000000000AA` (always passes).

Never commit a secret key. `.dev.vars` is gitignored — keep it that way.

## Things to know before changing the API

- **Existing links must keep working forever.** Ciphertexts are tagged
  `<keyId>.<data>` so retired keys can still decrypt old rows. Do not change the
  format without a migration path, and do not remove the unprefixed-legacy
  branch — the earliest links in production depend on it.
- **CAPTCHA verification fails closed.** A missing secret is a 500, not a free
  pass. Keep it that way.
- **Only `ValidationError` messages reach the client.** Everything else is
  logged and answered generically, so configuration and database state are not
  observable from outside.
- **Rate limiting lives in D1.** Per-isolate memory does not work on Workers:
  each isolate would grant its own budget.
- **`schema.sql` must stay idempotent and non-destructive.** Destructive
  statements belong in `schema.reset.sql`.

## Code Style

- Keep changes focused and small.
- Prefer clear naming over cleverness.
- Keep the CSP in `public/_headers` in mind for frontend changes; adding a
  third-party script means widening the policy for the whole site.

## Submitting Changes

- Open a PR with a clear description and screenshots if UI changes.
- Note any config or env var changes.
- If behavior changes, document it in `README.md` or `RUNBOOK.md`.

## Security

Please **do not open a public issue for a vulnerability.** Report it privately
through the contact page at <https://antiscrape.xyz/contact.html>, or via GitHub
private vulnerability reporting on this repository. Include reproduction steps
and, if you have one, a proof of concept. We will confirm receipt and keep you
updated on the fix.
