-- Password sign-in for ZimInvoice accounts.
-- Apply with: npx wrangler d1 migrations apply ziminvoice --remote
-- Existing email-code users keep signing in with a code until they set a password.
-- Do not put secrets in this file.

ALTER TABLE users ADD COLUMN password_hash TEXT;
ALTER TABLE users ADD COLUMN password_updated_at INTEGER;

CREATE TABLE IF NOT EXISTS auth_attempts (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS auth_attempts_subject ON auth_attempts (action, subject, created_at);
