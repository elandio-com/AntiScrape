-- AntiScrape database schema.
--
-- This file is idempotent and SAFE to run against a live database: it only
-- creates objects that do not already exist. It never drops anything.
--
-- To wipe and recreate everything from scratch (destroys all links), use
-- schema.reset.sql instead.
--
--   wrangler d1 execute antiscrape-db --remote --file=./schema.sql

-- ---------------------------------------------------------------------------
-- links: encrypted contact details behind a short ID
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  encrypted_data TEXT NOT NULL,
  type TEXT NOT NULL,                -- 'email', 'phone', 'whatsapp', 'telegram'
  delete_token_hash TEXT,            -- SHA-256 hex of the token issued at creation
  expires_at INTEGER,                -- unix seconds; NULL means the link never expires
  created_at INTEGER DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_links_expires_at
  ON links (expires_at) WHERE expires_at IS NOT NULL;

-- ---------------------------------------------------------------------------
-- analytics: aggregate event counters, no link IDs and no personal data
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS analytics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,          -- 'generate', 'unlock', 'delete'
  link_type TEXT NOT NULL,
  timestamp INTEGER DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_analytics_timestamp ON analytics (timestamp);

-- ---------------------------------------------------------------------------
-- rate_limits: fixed-window request counters shared across Workers isolates
-- ---------------------------------------------------------------------------
-- Rows are pruned opportunistically by the API; see DB_QUERIES.md for a manual
-- cleanup query if the table ever grows unexpectedly.
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,              -- '<scope>:<ip>:<window start ms>'
  count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL        -- unix seconds
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_expires_at ON rate_limits (expires_at);
