# Environment Variables Setup Guide

## Required

### `ENCRYPTION_KEY` (critical)

Master key for AES-256-GCM encryption. Must decode to exactly 32 bytes; the API
refuses to start encrypting with anything else.

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Set it in **Pages → Settings → Environment variables** as an **encrypted**
variable (Secret), for Production and Preview separately.

### `TURNSTILE_SECRET_KEY` (critical)

Server-side Turnstile secret. **The API fails closed without it**: if this is
missing, `/api/create` and `/api/decrypt` return `500` rather than silently
accepting every request. This is deliberate — a typo in the dashboard used to
disable bot protection site-wide with nothing but a log line to show for it.

The matching **site key** is public and lives in `public/config.js`.

## Optional

| Variable | Default | Purpose |
| --- | --- | --- |
| `ENCRYPTION_KEY_ID` | `1` | Identifier stamped onto new ciphertexts. Bump when rotating. |
| `ENCRYPTION_KEY_<id>` | — | A retired key, kept so its links still open. See rotation below. |
| `ENCRYPTION_KEY_LEGACY` | — | Key for links created before key IDs existed. See rotation below. |
| `TURNSTILE_EXPECTED_HOSTNAME` | — | If set, rejects Turnstile tokens minted for any other hostname. |
| `DEFAULT_TTL_DAYS` | unset | Expiry for newly created links. **Leave unset** so links never expire. |
| `ALLOW_INSECURE_NO_CAPTCHA` | unset | Set to `true` for local dev only. Never set in production. |

> `DEFAULT_TTL_DAYS` is opt-in on purpose. Left unset, every link lives forever,
> which is what a business embedding a link on its website needs. Setting it
> applies to newly created links only; existing links are never touched.

## Local development

Create `.dev.vars` in the project root (gitignored):

```bash
ENCRYPTION_KEY=your_base64_key_here
ALLOW_INSECURE_NO_CAPTCHA=true
```

Or use real Turnstile behaviour locally with Cloudflare's published test keys —
site key `1x00000000000000000000AA` in `config.js` and secret
`1x0000000000000000000000000000000AA` here (both always pass). Swap the secret
for `2x0000000000000000000000000000000AA` to test the failure path.

---

## Should you rotate at all?

**No, not on a schedule.** Deliberate policy, not an oversight.

Rotation exists to contain a key compromise: if the current key leaks, only
links created since the last rotation are exposed. That containment only works
if the old key can be **destroyed** — and here it cannot be, because old links
still need it to decrypt. Every retained key sits in the same Cloudflare
dashboard, so anyone who can steal one can steal all of them. Scheduled
rotation would add variables without adding security.

The other usual reasons do not apply either. AES-256-GCM with random 96-bit IVs
wants fewer than ~2^32 encryptions per key; this deployment is many orders of
magnitude below that. And the algorithm is not going to be broken within the
lifetime of these links.

What actually threatens long-lived links is losing the key or the data, not
cryptanalysis. So:

- Keep `ENCRYPTION_KEY` backed up **outside** the Cloudflare dashboard — a
  password manager or similar. If it exists in only one place, the links live
  or die with that place.
- Take periodic `wrangler d1 export` backups.
- Never point `schema.reset.sql` at production.

**If the key is actually compromised**, do not simply rotate — *re-encrypt*.
Decrypt every row with the old key, re-encrypt under the new one, write it back,
then delete the old key for real. That is the only sequence that both keeps
links working and makes the leaked key stop mattering. The key-ID format below
is what makes this safe to do incrementally.

## Key rotation without breaking links

If you do rotate — after a compromise, or because a policy demands it — this is
how to do it without breaking anything.

**Existing links keep working across every rotation, indefinitely, as long as
you never delete an old key.** This is the whole point of the design: a business
that embedded a link on its website in 2026 must still have a working link in
2036, no matter how many times you have rotated since.

Ciphertexts are stored as `<keyId>.<data>`. On unlock, the API reads the key ID
off the record and decrypts with whichever key produced it — not with the
current key. Rotation therefore only changes what *new* links are encrypted
with.

### Procedure

Say you are on key ID `1` and want to move to a new key.

1. **Generate the new key.**

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

2. **Keep the old key under its ID.** Add a new variable
   `ENCRYPTION_KEY_1` whose value is the *current* `ENCRYPTION_KEY`. Do this
   **before** step 3.

3. **Promote the new key.** Set `ENCRYPTION_KEY` to the new value and
   `ENCRYPTION_KEY_ID` to `2`.

4. **Redeploy**, then verify with the audit query below.

New links are now stamped `2.`; every `1.` link still opens via
`ENCRYPTION_KEY_1`.

### Links created before this change

Rows written by the original code have no `<keyId>.` prefix. They decrypt using
`ENCRYPTION_KEY_LEGACY`, falling back to `ENCRYPTION_KEY` when that is unset.

If you rotate, you **must** set `ENCRYPTION_KEY_LEGACY` to the original key at
the same time, or those pre-existing links will stop opening.

### Audit: which keys must I keep?

Run this before and after every rotation. Every key ID it lists must have a
configured variable, forever.

```bash
wrangler d1 execute antiscrape-db --remote --command \
  "SELECT CASE WHEN instr(encrypted_data,'.')>0 \
     THEN substr(encrypted_data,1,instr(encrypted_data,'.')-1) \
     ELSE '(legacy)' END AS key_id, COUNT(*) AS links \
   FROM links GROUP BY key_id;"
```

| Result | Variable that must exist |
| --- | --- |
| `(legacy)` | `ENCRYPTION_KEY_LEGACY` |
| `1` | `ENCRYPTION_KEY_1` (or `ENCRYPTION_KEY` if `ENCRYPTION_KEY_ID=1`) |
| `2` | `ENCRYPTION_KEY_2` (or `ENCRYPTION_KEY` if `ENCRYPTION_KEY_ID=2`) |

If a key referenced by stored rows is missing, unlocking those links returns
`500`, **not** `404`. That distinction is intentional: a missing key is a
recoverable server misconfiguration, and visitors should not be told the link is
gone when it is not. Restore the variable and the links work again.

### Re-encrypting old links (optional)

Rotation does not require it, and there is no supported migration script. Old
links stay readable indefinitely via their retained key, so the safe default is
to keep old keys rather than to re-encrypt.

---

## Deployment checklist

Before deploying:

- [ ] `ENCRYPTION_KEY` set (32 bytes, base64) as an encrypted variable
- [ ] `TURNSTILE_SECRET_KEY` set — without it the API returns 500 by design
- [ ] `ALLOW_INSECURE_NO_CAPTCHA` **not** set
- [ ] Every key ID in the audit query has a matching variable
- [ ] Database migrated (see `DEPLOYMENT.md`)

After deploying:

- [ ] Create a link through the UI and unlock it
- [ ] Open a link created *before* this deploy and confirm it still works
- [ ] Confirm rate limiting trips (see `RUNBOOK.md`)
