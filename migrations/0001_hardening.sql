-- Migration 0001: hardening
--
-- Upgrades a database created before the delete-token, expiry and D1-backed
-- rate limiting work. Existing links are preserved and keep working: their
-- delete_token_hash and expires_at are NULL, which means "no delete token" and
-- "never expires" respectively.
--
--   wrangler d1 execute antiscrape-db --remote --file=./migrations/0001_hardening.sql
--
-- ALTER TABLE ADD COLUMN fails if the column already exists. That is expected
-- and harmless if you have run this before — run the statements individually to
-- skip the ones already applied.

ALTER TABLE links ADD COLUMN delete_token_hash TEXT;
ALTER TABLE links ADD COLUMN expires_at INTEGER;

CREATE INDEX IF NOT EXISTS idx_links_expires_at
  ON links (expires_at) WHERE expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_analytics_timestamp ON analytics (timestamp);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_expires_at ON rate_limits (expires_at);
