-- ZimInvoice Services board ("I know a guy" / subcontractors).
-- Apply with: npx wrangler d1 migrations apply ziminvoice --remote
-- Apply this file to production D1 before using the Services board live.
-- Do not put secrets in this file.

CREATE TABLE IF NOT EXISTS service_listings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  location TEXT NOT NULL,
  description TEXT NOT NULL,
  rate_note TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS service_listings_status_created ON service_listings (status, created_at);
CREATE INDEX IF NOT EXISTS service_listings_category ON service_listings (category);
CREATE INDEX IF NOT EXISTS service_listings_user ON service_listings (user_id);
CREATE INDEX IF NOT EXISTS service_listings_user_created ON service_listings (user_id, created_at);

CREATE TABLE IF NOT EXISTS service_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  location TEXT NOT NULL,
  description TEXT NOT NULL,
  budget_note TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS service_requests_status_created ON service_requests (status, created_at);
CREATE INDEX IF NOT EXISTS service_requests_category ON service_requests (category);
CREATE INDEX IF NOT EXISTS service_requests_user ON service_requests (user_id);
CREATE INDEX IF NOT EXISTS service_requests_user_created ON service_requests (user_id, created_at);

CREATE TABLE IF NOT EXISTS service_offers (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  message TEXT NOT NULL,
  proposed_amount REAL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS service_offers_request ON service_offers (request_id);
CREATE INDEX IF NOT EXISTS service_offers_user ON service_offers (user_id);
CREATE INDEX IF NOT EXISTS service_offers_user_created ON service_offers (user_id, created_at);

CREATE TABLE IF NOT EXISTS service_reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reporter_user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS service_reports_reporter_created ON service_reports (reporter_user_id, created_at);
CREATE INDEX IF NOT EXISTS service_reports_target ON service_reports (target_type, target_id);
