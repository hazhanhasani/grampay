-- BluPal is the primary fiat collection provider. Provider callbacks are verified
-- by a server-to-server invoice status lookup; the webhook body is never trusted.
ALTER TABLE invoices ADD COLUMN payment_provider TEXT;
ALTER TABLE invoices ADD COLUMN blupal_invoice_id TEXT;
ALTER TABLE invoices ADD COLUMN blupal_payment_link TEXT;
ALTER TABLE invoices ADD COLUMN blupal_card_number TEXT;
ALTER TABLE invoices ADD COLUMN blupal_amount_irr INTEGER;
ALTER TABLE invoices ADD COLUMN blupal_final_amount_irr INTEGER;
ALTER TABLE invoices ADD COLUMN blupal_mode TEXT;
ALTER TABLE invoices ADD COLUMN blupal_status TEXT;
ALTER TABLE invoices ADD COLUMN blupal_transaction_id TEXT;
ALTER TABLE invoices ADD COLUMN blupal_payload_hash TEXT;
ALTER TABLE invoices ADD COLUMN blupal_confirmed_at TEXT;
ALTER TABLE invoices ADD COLUMN blupal_last_checked_at TEXT;
ALTER TABLE invoices ADD COLUMN quote_expires_at TEXT;
ALTER TABLE invoices ADD COLUMN payment_provider_error TEXT;

CREATE UNIQUE INDEX idx_invoices_blupal_invoice_id
ON invoices(blupal_invoice_id)
WHERE blupal_invoice_id IS NOT NULL;

CREATE TABLE blupal_webhook_events (
  id TEXT PRIMARY KEY,
  blupal_invoice_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  invoice_id TEXT REFERENCES invoices(id),
  verification_status TEXT NOT NULL CHECK (verification_status IN ('received','verified','rejected','review')),
  received_at TEXT NOT NULL,
  verified_at TEXT,
  UNIQUE (blupal_invoice_id,event_type,payload_hash)
);

CREATE INDEX idx_blupal_webhook_invoice
ON blupal_webhook_events(blupal_invoice_id,received_at);

INSERT OR IGNORE INTO schema_migrations(version) VALUES ('0003_blupal_primary_gateway');
