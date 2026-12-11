# GRAM PAY API Worker

- Worker: `gram-pay-api`
- API base URL: https://gram-pay-api.hazhanhasani4268.workers.dev
- Health: https://gram-pay-api.hazhanhasani4268.workers.dev/health
- Public config: https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/public/config
- D1: `gram-pay-db`
- D1 binding: `DB`
- D1 UUID: `bc6337c8-a965-43c4-af5b-717c99d8361e`

The Worker supports Telegram authentication, merchant onboarding, admin review, BluPal fiat invoices, GRAM PAY checkout, Bitpin public market pricing, merchant TON wallet registration, merchant API keys, outgoing signed webhooks and scheduled delivery retries.

## Configure Worker secrets and variables

### Required environment secrets
- `TELEGRAM_WEBHOOK_SECRET` — secret header value for Telegram webhook validation.
- `ADMIN_TELEGRAM_IDS` — comma-separated numeric Telegram IDs authorized as admins.
- `APP_CONFIG_ENCRYPTION_KEY` — dedicated high-entropy secret used to encrypt integration and webhook secrets at rest.

`TELEGRAM_BOT_TOKEN` and `BLUPAL_API_KEY` can be stored encrypted from the admin Integrations page; environment-secret values are also supported as a fallback. Never expose either credential to the Mini App.

### BluPal collection settings
- `BLUPAL_LIVE_PAYMENTS_ENABLED` — explicit boolean switch for live invoice creation. Enable only after the Live key is verified against an existing Live invoice, the callback is registered, the Bitpin public quote works and the manual GRAM settlement process is ready for a controlled low-value test.
- Callback/Webhook URL: `https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/webhooks/blupal`. This is a server-to-server notification endpoint, not a customer redirect.
- `BLUPAL_TEST_INVOICE_ID` — existing Live invoice ID for a read-only API status check. It is required unless GRAM PAY already has a provider-linked local invoice. The connection test never creates an invoice. A successful Live status lookup unlocks new invoice creation; changing the API key or reference ID locks it again until reverified.

### Bitpin market-data settings
- `BITPIN_API_BASE` — optional; one of `https://api.bitpin.org`, `https://api.bitpin.ir` or `https://api.bitpin.market`.
- `BITPIN_MARKET_SYMBOL` — optional; defaults to `GRAM_IRT`.
- No Bitpin API key or secret is required. The Worker does not authenticate to Bitpin, access private account data, place orders, deposit or withdraw assets. Legacy private Bitpin credentials are removed from the encrypted integration settings.

### TON manual settlement
- Merchant destination TON addresses are registered in the Mini App and require admin verification. Memo/Comment is optional.
- The operator sends GRAM manually from an external wallet after BluPal confirms the fiat payment, then records the transaction hash in the admin panel.
- No treasury private key, automatic withdrawal signer or automated TON deposit monitor is required in this release.
- `TON_RPC_URL` and `TON_RPC_API_KEY` are optional and used only for read-only network diagnostics; they do not enable transfers.

### Other settings
- The separate bank/Zibal fields are reserved for future integrations and are not required for BluPal payment verification.
- `LIVE_OPERATIONS_ENABLED` and `TON_LIVE_PAYOUTS_ENABLED` are obsolete for this manual-settlement release and are ignored/removed from stored integration configuration.
- `ALLOWED_ORIGINS` is a comma-separated list of exact origins if the Mini App is served from a separate frontend.

## Merchant API and webhooks

- API key management: `GET/POST /api/v1/merchant/api-keys`, `POST /api/v1/merchant/api-keys/{id}/revoke`.
- Merchant API authentication: `Authorization: Bearer gp_live_<secret>`.
- Webhook management: `GET/POST /api/v1/merchant/webhooks`, `POST /api/v1/merchant/webhooks/{id}/rotate`, `POST /api/v1/merchant/webhooks/{id}/disable`, and `GET /api/v1/merchant/webhooks/{id}/deliveries`.
- Supported events: `invoice.created`, `invoice.payment_confirmed`, `invoice.payment_review`, and `invoice.expired`.
- Outgoing webhook deliveries are signed with HMAC-SHA256 and retried by a one-minute Cron Trigger. See `docs/API.md` for the exact signature format and scopes.

## Telegram bot commands

The bot menu exposes `/start`, `/help`, `/status`, `/invoice`, `/wallet`, and `/api`. Invoice, wallet and API commands deep-link to their Mini App sections.

## D1 migrations

The reproducible schema is in `cloudflare/migrations/`. Apply migrations in order, including `0005_api_keys_and_webhook_delivery.sql`, `0006_manual_gram_payouts.sql` and `0007_merchant_net_gram_ledger.sql`, before deploying code that uses the new columns.

## Wallet and payment boundaries

Merchant destination wallets are mainnet TON addresses. Memo/Comment is optional and stored separately. New wallets start as pending and require admin review. A verified wallet does not itself trigger an on-chain transfer.

A BluPal `payment.completed` callback is only a notification. The Worker performs a fresh server-to-server invoice lookup and verifies Live mode, PAID status, exact amounts and transaction ID. A verified fiat payment is not the same as a completed GRAM transfer. An admin must send GRAM manually and record the TON transaction hash before the invoice becomes completed; this record is an operator attestation, not an automatic on-chain verification.

Never commit bot tokens, BluPal credentials, API keys, webhook secrets, treasury signer material or bank credentials.
