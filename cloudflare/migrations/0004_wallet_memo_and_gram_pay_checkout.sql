-- Optional TON transfer comment for each merchant destination wallet.
-- Public invoice tokens let customers view a GRAM PAY hosted checkout without leaving for the payment provider.
ALTER TABLE merchant_wallets ADD COLUMN memo TEXT;
ALTER TABLE invoices ADD COLUMN public_token TEXT;

CREATE UNIQUE INDEX idx_invoices_public_token
ON invoices(public_token)
WHERE public_token IS NOT NULL;

INSERT OR IGNORE INTO schema_migrations(version) VALUES ('0004_wallet_memo_and_gram_pay_checkout');
