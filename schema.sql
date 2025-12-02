DROP TABLE IF EXISTS links;
CREATE TABLE links (
  id TEXT PRIMARY KEY,
  encrypted_data TEXT NOT NULL,
  type TEXT NOT NULL, -- 'email', 'phone', 'whatsapp', 'telegram'
  created_at INTEGER DEFAULT (unixepoch())
);

DROP TABLE IF EXISTS analytics;
CREATE TABLE analytics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL, -- 'generate', 'unlock'
  link_type TEXT NOT NULL,
  timestamp INTEGER DEFAULT (unixepoch())
);
