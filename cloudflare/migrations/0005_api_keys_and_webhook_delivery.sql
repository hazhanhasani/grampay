-- Merchant API key ownership/expiry and encrypted outgoing webhook secrets.
-- Existing credentials are not modified; existing endpoints remain inactive until configured.

ALTER TABLE api_keys ADD COLUMN created_by_user_id TEXT REFERENCES app_users(id);
ALTER TABLE api_keys ADD COLUMN expires_at TEXT;

ALTER TABLE webhook_endpoints ADD COLUMN label TEXT NOT NULL DEFAULT 'Primary';
ALTER TABLE webhook_endpoints ADD COLUMN secret_ciphertext TEXT;
ALTER TABLE webhook_endpoints ADD COLUMN updated_at TEXT;

ALTER TABLE webhook_deliveries ADD COLUMN delivered_at TEXT;
ALTER TABLE webhook_deliveries ADD COLUMN last_error TEXT;

CREATE INDEX idx_api_keys_active_merchant
  ON api_keys(merchant_id, revoked_at, expires_at);

CREATE INDEX idx_webhook_endpoints_merchant_active
  ON webhook_endpoints(merchant_id, is_active, created_at);

CREATE INDEX idx_webhook_deliveries_due
  ON webhook_deliveries(status, next_attempt_at, created_at);

INSERT OR IGNORE INTO schema_migrations(version)
VALUES ('0005_api_keys_and_webhook_delivery');
