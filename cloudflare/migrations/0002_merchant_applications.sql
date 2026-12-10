CREATE TABLE merchant_applications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES app_users(id) ON DELETE CASCADE,
  store_name TEXT NOT NULL,
  bot_username TEXT,
  website_url TEXT,
  channel_username TEXT,
  support_username TEXT NOT NULL,
  referral_code TEXT,
  daily_revenue_band TEXT NOT NULL CHECK (daily_revenue_band IN ('1_2m','2_5m','5_20m','20_50m','50_100m')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  merchant_id TEXT REFERENCES merchants(id),
  admin_note TEXT,
  reviewed_by TEXT REFERENCES app_users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX idx_merchant_applications_status_date
  ON merchant_applications(status, created_at);

CREATE INDEX idx_merchant_applications_user
  ON merchant_applications(user_id);

INSERT OR IGNORE INTO schema_migrations(version) VALUES ('0002_merchant_applications');
