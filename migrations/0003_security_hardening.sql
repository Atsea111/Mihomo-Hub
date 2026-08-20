CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  password_version TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_expiry
ON sessions(expires_at);

CREATE INDEX IF NOT EXISTS idx_login_attempts_updated_at
ON login_attempts(updated_at);

ALTER TABLE profiles ADD COLUMN credential_version INTEGER NOT NULL DEFAULT 0;

-- Existing public credentials predate the current validation policy. Disable
-- every legacy profile until it is edited, rotated and stamped by current code.
UPDATE profiles
SET enabled = 0, updated_at = CURRENT_TIMESTAMP
WHERE deleted_at IS NULL;
