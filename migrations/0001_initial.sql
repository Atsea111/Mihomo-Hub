PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO users (id, role, created_at)
VALUES ('local-admin', 'admin', CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local-admin',
  config_name TEXT NOT NULL,
  output_filename TEXT NOT NULL,
  remark TEXT NOT NULL DEFAULT '',
  slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
  template_id TEXT NOT NULL,
  template_hash TEXT NOT NULL,
  token_enabled INTEGER NOT NULL DEFAULT 0 CHECK (token_enabled IN (0, 1)),
  token_digest TEXT,
  token_ciphertext TEXT,
  expiration_mode TEXT NOT NULL DEFAULT 'never' CHECK (expiration_mode IN ('never', 'days')),
  expires_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  rendered_yaml_ciphertext TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  FOREIGN KEY (owner_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_profiles_owner_updated
ON profiles(owner_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_profiles_expiry
ON profiles(owner_id, expires_at)
WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  name TEXT NOT NULL,
  url_ciphertext TEXT NOT NULL,
  position INTEGER NOT NULL,
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
  UNIQUE (profile_id, name)
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_profile
ON subscriptions(profile_id, position);

CREATE TABLE IF NOT EXISTS custom_rules (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  rule_type TEXT NOT NULL,
  value TEXT NOT NULL,
  policy TEXT NOT NULL,
  position INTEGER NOT NULL,
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_custom_rules_profile
ON custom_rules(profile_id, position);

CREATE TABLE IF NOT EXISTS daily_stats (
  profile_id TEXT NOT NULL,
  day TEXT NOT NULL,
  successful_requests INTEGER NOT NULL DEFAULT 0,
  response_bytes INTEGER NOT NULL DEFAULT 0,
  token_failures INTEGER NOT NULL DEFAULT 0,
  expired_requests INTEGER NOT NULL DEFAULT 0,
  last_accessed_at TEXT,
  PRIMARY KEY (profile_id, day),
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS site_settings (
  owner_id TEXT PRIMARY KEY,
  decoy_url TEXT,
  site_title TEXT NOT NULL DEFAULT 'Mihomo Hub',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS login_attempts (
  id TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL,
  blocked_until TEXT,
  updated_at TEXT NOT NULL
);

