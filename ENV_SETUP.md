# Environment Variables Setup Guide

## Required Environment Variables

### 1. ENCRYPTION_KEY (CRITICAL)

**Purpose**: Master encryption key for AES-256-GCM encryption

**Generate**:
```bash
node -e "console.log(crypto.randomBytes(32).toString('base64'))"
```

**Example output**: `a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6==`

**Add to Cloudflare Pages**:
1. Go to Pages project → Settings → Environment variables
2. Click "Add variable"
3. Name: `ENCRYPTION_KEY`
4. Value: (paste generated base64 string)
5. Environment: Production (and Preview if needed)
6. Click "Save"

## Local Development Setup

### Option 1: Using .dev.vars (Recommended)

Create `.dev.vars` in project root:
```bash
# Generate key
ENCRYPTION_KEY=$(node -e "console.log(crypto.randomBytes(32).toString('base64'))")

# Create file
cat > .dev.vars << EOF
ENCRYPTION_KEY=$ENCRYPTION_KEY
EOF
```

**Important**: Add `.dev.vars` to `.gitignore`!

## Testing Environment Variables

### Test Locally

```bash
# Start dev server
npx wrangler pages dev public --port 8788

# Test create
curl -X POST http://localhost:8788/api/create \
  -H "Content-Type: application/json" \
  -d '{"value":"test@example.com","type":"email"}'

# Should return: {"id":"..."}
```

### Test on Production

```bash
# Test create (should work without auth)
curl -X POST https://antiscrape.xyz/api/create \
  -H "Content-Type: application/json" \
  -d '{"value":"test@example.com","type":"email"}'
```

---

## Security Checklist

- [ ] Generated strong ENCRYPTION_KEY (32 bytes, base64 encoded)
- [ ] Added ENCRYPTION_KEY to Cloudflare Pages (Production)
- [ ] Created `.dev.vars` for local development
- [ ] Added `.dev.vars` to `.gitignore`
- [ ] Tested encryption/decryption locally
- [ ] Tested on production after deployment

---

## Troubleshooting

### Error: "ENCRYPTION_KEY environment variable not set"

**Solution**: 
1. Check Cloudflare Pages → Settings → Environment variables
2. Ensure `ENCRYPTION_KEY` is set for Production environment
3. Redeploy the project

### Error: "Failed to decrypt"

**Possible causes**:
1. Encryption key changed (old links won't work)
2. Corrupted encrypted data
3. Rate limit exceeded (wait 1 minute)

## Key Rotation (Advanced)

If you need to rotate the encryption key:

1. **Generate new key**:
   ```bash
   node -e "console.log(crypto.randomBytes(32).toString('base64'))"
   ```

2. **Update environment variable** in Cloudflare Pages

3. **Important**: Old links will stop working!

4. **Migration strategy** (optional):
   - Keep old key as `ENCRYPTION_KEY_OLD`
   - Try decrypting with new key first, fallback to old
   - Gradually phase out old links

---

## Production Deployment Checklist

Before deploying:
- [ ] Environment variables set in Cloudflare Pages
- [ ] `.dev.vars` added to `.gitignore`
- [ ] No hardcoded keys in code
- [ ] Tested locally with `.dev.vars`
- [ ] Ready to test on production

After deploying:
- [ ] Test link generation
- [ ] Test link unlocking
- [ ] Test rate limiting (spam unlock endpoint)
- [ ] Monitor for errors in Cloudflare dashboard
