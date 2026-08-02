-- DESTRUCTIVE: drops every table and recreates them empty.
--
-- Running this against production PERMANENTLY DELETES every protected link.
-- There is no undo. For normal setup and upgrades use schema.sql, which is
-- idempotent and non-destructive.
--
-- Intended for local development and first-time database creation only.
--
--   wrangler d1 execute antiscrape-db --local --file=./schema.reset.sql

DROP TABLE IF EXISTS links;
DROP TABLE IF EXISTS analytics;
DROP TABLE IF EXISTS rate_limits;

CREATE TABLE links (
  id TEXT PRIMARY KEY,
  encrypted_data TEXT NOT NULL,
  type TEXT NOT NULL,
  delete_token_hash TEXT,
  expires_at INTEGER,
  created_at INTEGER DEFAULT (unixepoch())
);

CREATE INDEX idx_links_expires_at ON links (expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE analytics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  link_type TEXT NOT NULL,
  timestamp INTEGER DEFAULT (unixepoch())
);

CREATE INDEX idx_analytics_timestamp ON analytics (timestamp);

CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);

CREATE INDEX idx_rate_limits_expires_at ON rate_limits (expires_at);
