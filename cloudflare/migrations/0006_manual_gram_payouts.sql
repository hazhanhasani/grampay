-- Snapshot the verified merchant destination on each invoice.
-- Crypto transfers remain manual; the admin records the transaction hash after sending GRAM.

ALTER TABLE invoices ADD COLUMN payout_wallet_id TEXT REFERENCES merchant_wallets(id);
ALTER TABLE invoices ADD COLUMN payout_wallet_address TEXT;
ALTER TABLE invoices ADD COLUMN payout_wallet_memo TEXT;

CREATE TABLE manual_payouts (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL UNIQUE REFERENCES invoices(id),
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  wallet_id TEXT NOT NULL REFERENCES merchant_wallets(id),
  wallet_address TEXT NOT NULL,
  wallet_memo TEXT,
  gram_amount_nano INTEGER NOT NULL CHECK (gram_amount_nano > 0),
  tx_hash TEXT NOT NULL UNIQUE,
  admin_user_id TEXT NOT NULL REFERENCES app_users(id),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX idx_manual_payouts_merchant_created
  ON manual_payouts(merchant_id, created_at DESC);

INSERT OR IGNORE INTO schema_migrations(version)
VALUES ('0006_manual_gram_payouts');
