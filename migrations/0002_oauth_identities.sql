-- Links a Google account to a ZimInvoice user.
-- Apply with: npx wrangler d1 migrations apply ziminvoice --remote
-- The Google callback still signs in by verified email if this table is missing.
-- Do not put secrets in this file.

CREATE TABLE IF NOT EXISTS oauth_identities (
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, provider_user_id)
);

CREATE INDEX IF NOT EXISTS oauth_identities_user ON oauth_identities (user_id);
CREATE INDEX IF NOT EXISTS oauth_identities_email ON oauth_identities (email);
