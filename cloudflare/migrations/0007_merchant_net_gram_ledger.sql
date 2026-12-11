-- Merchant GRAM ledger, transparent platform charges and manually entered settlement costs.
-- All GRAM values are stored in nano-GRAM. TON network fees are recorded in nano-TON
-- and their GRAM equivalent is separately entered for merchant-balance deduction.

ALTER TABLE price_quotes ADD COLUMN gross_gram_amount_nano INTEGER NOT NULL DEFAULT 0 CHECK (gross_gram_amount_nano >= 0);
ALTER TABLE price_quotes ADD COLUMN service_fee_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (service_fee_gram_nano >= 0);
ALTER TABLE price_quotes ADD COLUMN spread_fee_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (spread_fee_gram_nano >= 0);

ALTER TABLE invoices ADD COLUMN gross_gram_amount_nano INTEGER NOT NULL DEFAULT 0 CHECK (gross_gram_amount_nano >= 0);
ALTER TABLE invoices ADD COLUMN service_fee_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (service_fee_gram_nano >= 0);
ALTER TABLE invoices ADD COLUMN spread_fee_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (spread_fee_gram_nano >= 0);

ALTER TABLE manual_payouts ADD COLUMN exchange_fee_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (exchange_fee_gram_nano >= 0);
ALTER TABLE manual_payouts ADD COLUMN withdrawal_fee_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (withdrawal_fee_gram_nano >= 0);
ALTER TABLE manual_payouts ADD COLUMN network_fee_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (network_fee_gram_nano >= 0);
ALTER TABLE manual_payouts ADD COLUMN fiat_payment_fee_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (fiat_payment_fee_gram_nano >= 0);
ALTER TABLE manual_payouts ADD COLUMN other_fee_gram_nano INTEGER NOT NULL DEFAULT 0 CHECK (other_fee_gram_nano >= 0);
ALTER TABLE manual_payouts ADD COLUMN network_fee_ton_nano INTEGER NOT NULL DEFAULT 0 CHECK (network_fee_ton_nano >= 0);

-- One GRAM liability account per merchant and separate system custody/revenue/expense accounts.
INSERT OR IGNORE INTO ledger_accounts(id,account_code,owner_type,owner_id,asset_code,description)
SELECT lower(hex(randomblob(16))),'merchant_gram_available_'||id,'merchant',id,'GRAM','Merchant net GRAM balance'
FROM merchants;

INSERT OR IGNORE INTO ledger_accounts(id,account_code,owner_type,owner_id,asset_code,description) VALUES
(lower(hex(randomblob(16))),'system_gram_treasury','system','treasury','GRAM','GRAM held for merchant settlement'),
(lower(hex(randomblob(16))),'system_gram_service_fee_revenue','system','platform','GRAM','GRAM PAY service fee revenue'),
(lower(hex(randomblob(16))),'system_gram_spread_revenue','system','platform','GRAM','GRAM PAY pricing spread revenue'),
(lower(hex(randomblob(16))),'system_gram_exchange_fee_expense','system','expenses','GRAM','Merchant exchange fee expense'),
(lower(hex(randomblob(16))),'system_gram_withdrawal_fee_expense','system','expenses','GRAM','Merchant exchange withdrawal fee expense'),
(lower(hex(randomblob(16))),'system_gram_network_fee_expense','system','expenses','GRAM','Merchant TON network fee charged in GRAM equivalent'),
(lower(hex(randomblob(16))),'system_gram_fiat_payment_fee_expense','system','expenses','GRAM','Merchant fiat collection or payment gateway fee expense'),
(lower(hex(randomblob(16))),'system_gram_other_fee_expense','system','expenses','GRAM','Other merchant settlement expenses');

-- Backfill existing confirmed invoices as net merchant credits. Historical platform fee
-- equivalents are intentionally left at zero because the old schema did not snapshot
-- them in GRAM; the original Toman service fee remains available on each invoice.
INSERT OR IGNORE INTO ledger_transactions(id,idempotency_key,reference_type,reference_id,status,description,created_at)
SELECT lower(hex(randomblob(16))),'legacy-invoice-credit:'||i.id,'invoice_credit',i.id,'posted',
       'Legacy confirmed invoice credit',COALESCE(i.paid_at,i.updated_at,i.created_at)
FROM invoices i
WHERE i.status IN ('bank_confirmed','asset_acquired','credited','batched','payout_pending','completed')
  AND i.gram_amount_nano > 0;

INSERT OR IGNORE INTO ledger_entries(id,ledger_transaction_id,ledger_account_id,asset_code,amount_minor,created_at)
SELECT lower(hex(randomblob(16))),lt.id,la.id,'GRAM',i.gram_amount_nano,COALESCE(i.paid_at,i.updated_at,i.created_at)
FROM invoices i
JOIN ledger_transactions lt ON lt.idempotency_key='legacy-invoice-credit:'||i.id
JOIN ledger_accounts la ON la.account_code='merchant_gram_available_'||i.merchant_id
WHERE i.status IN ('bank_confirmed','asset_acquired','credited','batched','payout_pending','completed')
  AND i.gram_amount_nano > 0;

INSERT OR IGNORE INTO ledger_entries(id,ledger_transaction_id,ledger_account_id,asset_code,amount_minor,created_at)
SELECT lower(hex(randomblob(16))),lt.id,la.id,'GRAM',-i.gram_amount_nano,COALESCE(i.paid_at,i.updated_at,i.created_at)
FROM invoices i
JOIN ledger_transactions lt ON lt.idempotency_key='legacy-invoice-credit:'||i.id
JOIN ledger_accounts la ON la.account_code='system_gram_treasury'
WHERE i.status IN ('bank_confirmed','asset_acquired','credited','batched','payout_pending','completed')
  AND i.gram_amount_nano > 0;

-- Backfill previously recorded manual transfers as full-amount payouts. No historical
-- fee is invented; newly recorded payouts will contain the actual fee breakdown.
INSERT OR IGNORE INTO ledger_transactions(id,idempotency_key,reference_type,reference_id,status,description,created_at)
SELECT lower(hex(randomblob(16))),'legacy-manual-payout:'||mp.invoice_id,'manual_payout',mp.invoice_id,'posted',
       'Legacy manual GRAM payout',mp.created_at
FROM manual_payouts mp
WHERE mp.gram_amount_nano > 0;

INSERT OR IGNORE INTO ledger_entries(id,ledger_transaction_id,ledger_account_id,asset_code,amount_minor,created_at)
SELECT lower(hex(randomblob(16))),lt.id,la.id,'GRAM',-mp.gram_amount_nano,mp.created_at
FROM manual_payouts mp
JOIN ledger_transactions lt ON lt.idempotency_key='legacy-manual-payout:'||mp.invoice_id
JOIN ledger_accounts la ON la.account_code='merchant_gram_available_'||mp.merchant_id
WHERE mp.gram_amount_nano > 0;

INSERT OR IGNORE INTO ledger_entries(id,ledger_transaction_id,ledger_account_id,asset_code,amount_minor,created_at)
SELECT lower(hex(randomblob(16))),lt.id,la.id,'GRAM',mp.gram_amount_nano,mp.created_at
FROM manual_payouts mp
JOIN ledger_transactions lt ON lt.idempotency_key='legacy-manual-payout:'||mp.invoice_id
JOIN ledger_accounts la ON la.account_code='system_gram_treasury'
WHERE mp.gram_amount_nano > 0;

CREATE INDEX IF NOT EXISTS idx_ledger_transactions_reference
  ON ledger_transactions(reference_type,reference_id,created_at);

INSERT OR IGNORE INTO schema_migrations(version)
VALUES ('0007_merchant_net_gram_ledger');
