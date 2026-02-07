# Contributing

Thanks for your interest in contributing to AntiScrape.

## Getting Started

1. Fork the repo and create your branch from `main`.
2. Install dependencies:

```bash
npm install
```

3. Create `.dev.vars`:

```bash
ENCRYPTION_KEY=your_base64_key_here
TURNSTILE_SECRET_KEY=your_turnstile_secret
```

4. Start local dev:

```bash
npx wrangler pages dev public --port 8788
```

## Code Style

- Keep changes focused and small.
- Prefer clear naming over cleverness.
- Keep CSP restrictions in mind for frontend changes.

## Submitting Changes

- Open a PR with a clear description and screenshots if UI changes.
- Note any config or env var changes.
- If behavior changes, document it in `README.md` or `RUNBOOK.md`.

## Security

If you discover a security issue, please open an issue with the `[security]` label or contact us via the website contact form.
