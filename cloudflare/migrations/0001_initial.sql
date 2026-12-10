CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  label TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  last_used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE app_users (
  id TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL UNIQUE,
  username TEXT,
  first_name TEXT,
  last_name TEXT,
  language_code TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','merchant','support','finance','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','blocked')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES app_users(id),
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  ip_hash TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES app_users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT
);

CREATE TABLE bank_transactions (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_transaction_id TEXT NOT NULL,
  amount_toman INTEGER NOT NULL CHECK (amount_toman > 0),
  direction TEXT NOT NULL DEFAULT 'credit' CHECK (direction IN ('credit','debit')),
  status TEXT NOT NULL DEFAULT 'unmatched' CHECK (status IN ('unmatched','matched','confirmed','reversed','rejected','review')),
  occurred_at TEXT NOT NULL,
  payer_reference TEXT,
  matched_invoice_id TEXT REFERENCES invoices(id),
  raw_payload_hash TEXT,
  matched_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (provider,provider_transaction_id)
);

CREATE TABLE exchange_orders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_order_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  invoice_id TEXT REFERENCES invoices(id),
  side TEXT NOT NULL CHECK (side IN ('buy','sell')),
  market_symbol TEXT NOT NULL,
  requested_quote_toman INTEGER,
  filled_quote_toman INTEGER,
  filled_asset_nano INTEGER,
  average_price_toman_micro INTEGER,
  fee_toman INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created','submitted','open','partially_filled','filled','cancelled','rejected','unknown')),
  raw_response_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (provider,provider_order_id)
);

CREATE TABLE inventory_lots (
  id TEXT PRIMARY KEY,
  source_exchange_order_id TEXT REFERENCES exchange_orders(id),
  asset_symbol TEXT NOT NULL DEFAULT 'GRAM',
  acquired_nano INTEGER NOT NULL CHECK (acquired_nano > 0),
  remaining_nano INTEGER NOT NULL CHECK (remaining_nano >= 0),
  cost_toman INTEGER NOT NULL CHECK (cost_toman >= 0),
  acquired_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','depleted','locked'))
);

CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  external_id TEXT,
  idempotency_key TEXT NOT NULL,
  price_quote_id TEXT NOT NULL REFERENCES price_quotes(id),
  amount_toman INTEGER NOT NULL CHECK (amount_toman > 0),
  asset_symbol TEXT NOT NULL DEFAULT 'GRAM',
  network_code TEXT NOT NULL DEFAULT 'TON',
  gram_amount_nano INTEGER NOT NULL CHECK (gram_amount_nano > 0),
  service_fee_toman INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created','waiting_for_bank','bank_confirmed','asset_acquired','credited','batched','payout_pending','completed','expired','under_review','cancelled','failed')),
  expires_at TEXT NOT NULL,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (merchant_id,idempotency_key),
  UNIQUE (merchant_id,external_id)
);

CREATE TABLE ledger_accounts (
  id TEXT PRIMARY KEY,
  account_code TEXT NOT NULL UNIQUE,
  owner_type TEXT NOT NULL CHECK (owner_type IN ('system','merchant','customer','exchange')),
  owner_id TEXT NOT NULL,
  asset_code TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (owner_type,owner_id,asset_code,account_code)
);

CREATE TABLE ledger_entries (
  id TEXT PRIMARY KEY,
  ledger_transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id),
  ledger_account_id TEXT NOT NULL REFERENCES ledger_accounts(id),
  asset_code TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor <> 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (ledger_transaction_id,ledger_account_id,asset_code)
);

CREATE TABLE ledger_transactions (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('pending','posted','reversed')),
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE merchant_memberships (
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  user_id TEXT NOT NULL REFERENCES app_users(id),
  member_role TEXT NOT NULL DEFAULT 'owner' CHECK (member_role IN ('owner','admin','finance','viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (merchant_id, user_id)
);

CREATE TABLE merchant_wallets (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  asset_symbol TEXT NOT NULL DEFAULT 'GRAM',
  network_code TEXT NOT NULL DEFAULT 'TON',
  address TEXT NOT NULL,
  label TEXT,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','disabled')),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (merchant_id, network_code, address)
);

CREATE TABLE merchants (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  legal_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended','rejected')),
  default_fee_ppm INTEGER NOT NULL DEFAULT 10000 CHECK (default_fee_ppm >= 0),
  default_spread_ppm INTEGER NOT NULL DEFAULT 15000 CHECK (default_spread_ppm >= 0),
  min_invoice_toman INTEGER NOT NULL DEFAULT 50000 CHECK (min_invoice_toman >= 0),
  max_invoice_toman INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE payout_items (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES settlement_batches(id),
  invoice_id TEXT NOT NULL UNIQUE REFERENCES invoices(id),
  gram_amount_nano INTEGER NOT NULL CHECK (gram_amount_nano > 0),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','paid','failed','review')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE price_quotes (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  amount_toman INTEGER NOT NULL CHECK (amount_toman > 0),
  asset_symbol TEXT NOT NULL DEFAULT 'GRAM',
  network_code TEXT NOT NULL DEFAULT 'TON',
  market_symbol TEXT,
  reference_price_toman_micro INTEGER NOT NULL CHECK (reference_price_toman_micro > 0),
  locked_price_toman_micro INTEGER NOT NULL CHECK (locked_price_toman_micro > 0),
  gram_amount_nano INTEGER NOT NULL CHECK (gram_amount_nano > 0),
  service_fee_toman INTEGER NOT NULL DEFAULT 0 CHECK (service_fee_toman >= 0),
  fee_ppm INTEGER NOT NULL DEFAULT 0 CHECK (fee_ppm >= 0),
  spread_ppm INTEGER NOT NULL DEFAULT 0 CHECK (spread_ppm >= 0),
  price_source TEXT NOT NULL,
  quoted_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','consumed','expired','released'))
);

CREATE TABLE schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE settlement_batches (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  window_start TEXT NOT NULL,
  window_end TEXT NOT NULL,
  total_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (total_gram_nano >= 0),
  item_count INTEGER NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','review','approved','processing','completed','failed','cancelled')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  processed_at TEXT,
  UNIQUE (merchant_id,window_start,window_end)
);

CREATE TABLE system_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE telegram_updates (
  update_id INTEGER PRIMARY KEY,
  payload_json TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE webhook_deliveries (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  endpoint_id TEXT NOT NULL REFERENCES webhook_endpoints(id),
  event_type TEXT NOT NULL,
  event_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','delivering','delivered','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  last_response_code INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (endpoint_id,event_id)
);

CREATE TABLE webhook_endpoints (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  url TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  events_json TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE withdrawals (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES settlement_batches(id),
  merchant_wallet_id TEXT NOT NULL REFERENCES merchant_wallets(id),
  provider TEXT NOT NULL,
  provider_withdrawal_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  gram_amount_nano INTEGER NOT NULL CHECK (gram_amount_nano > 0),
  network_code TEXT NOT NULL DEFAULT 'TON',
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created','otp_required','submitted','processing','confirmed','failed','unknown')),
  tx_hash TEXT,
  requested_at TEXT,
  confirmed_at TEXT,
  failure_reason TEXT,
  UNIQUE (provider,provider_withdrawal_id)
);

CREATE INDEX idx_api_keys_merchant ON api_keys(merchant_id,revoked_at);

CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_user_id,created_at);

CREATE INDEX idx_audit_logs_resource ON audit_logs(resource_type,resource_id,created_at);

CREATE INDEX idx_auth_sessions_expiry ON auth_sessions(expires_at);

CREATE INDEX idx_auth_sessions_user ON auth_sessions(user_id);

CREATE INDEX idx_bank_transactions_status_date ON bank_transactions(status,occurred_at);

CREATE INDEX idx_exchange_orders_status ON exchange_orders(status,created_at);

CREATE INDEX idx_inventory_lots_available ON inventory_lots(asset_symbol,status,acquired_at);

CREATE INDEX idx_invoices_merchant_date ON invoices(merchant_id,created_at);

CREATE INDEX idx_invoices_status_date ON invoices(status,created_at);

CREATE INDEX idx_ledger_entries_account_date ON ledger_entries(ledger_account_id,created_at);

CREATE INDEX idx_ledger_entries_asset ON ledger_entries(asset_code,created_at);

CREATE INDEX idx_merchant_wallets_merchant ON merchant_wallets(merchant_id,status);

CREATE INDEX idx_price_quotes_expiry ON price_quotes(status,expires_at);

CREATE INDEX idx_price_quotes_merchant_date ON price_quotes(merchant_id,quoted_at);

CREATE INDEX idx_settlement_batches_status ON settlement_batches(status,window_start);

CREATE INDEX idx_withdrawals_status ON withdrawals(status,requested_at);

INSERT OR IGNORE INTO schema_migrations(version) VALUES ('0001_initial');
INSERT OR IGNORE INTO system_settings(setting_key,setting_value) VALUES ('asset_symbol','GRAM'),('network_code','TON'),('payment_currency','TOMAN'),('pricing_mode','invoice'),('settlement_interval_minutes','60'),('fee_mode','both'),('operating_mode','simulation'),('live_trading_enabled','false'),('bank_verification_enabled','false'),('payouts_enabled','false');
