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

### Required secrets
- `TELEGRAM_BOT_TOKEN` — Telegram bot token.
- `TELEGRAM_WEBHOOK_SECRET` — secret header value for Telegram webhook validation.
- `ADMIN_TELEGRAM_IDS` — comma-separated numeric Telegram IDs authorized as admins.
- `APP_CONFIG_ENCRYPTION_KEY` — dedicated high-entropy secret used to encrypt integration and webhook secrets at rest.
- `BLUPAL_API_KEY` — BluPal Live API key. Keep it server-side; never expose it to the Mini App.

### BluPal collection settings
- `BLUPAL_LIVE_PAYMENTS_ENABLED` — explicit boolean switch for live invoice creation. Leave false until the full fiat-to-GRAM fulfilment and ledger flow is ready for a controlled launch.
- Callback/Webhook URL: `https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/webhooks/blupal`. This is a server-to-server notification endpoint, not a customer redirect.
- `BLUPAL_TEST_INVOICE_ID` — optional existing Live invoice ID for a read-only API status check. The connection test never creates an invoice.

### Bitpin market-data settings
- `BITPIN_API_BASE` — optional; one of `https://api.bitpin.org`, `https://api.bitpin.ir` or `https://api.bitpin.market`.
- `BITPIN_MARKET_SYMBOL` — optional; defaults to `GRAM_IRT`.
- No Bitpin API key or secret is required. The Worker does not authenticate to Bitpin, access private account data, place orders, deposit or withdraw assets. Legacy private Bitpin credentials are removed from the encrypted integration settings.

### TON and treasury settings
- `TON_RPC_URL` — optional TON Center API v2 mainnet URL.
- `TON_RPC_API_KEY` — optional TON Center API key.
- `TON_TREASURY_ADDRESS` — treasury address, once the custody and deposit attribution design is approved.
- Do not place an unrestricted hot-wallet private key in browser code or ordinary Worker variables. Automated TON withdrawals require an isolated signer or managed custody service, strict limits and independent security review.
- TON deposit monitoring and automated withdrawal signing are not enabled in this release.

### Other settings
- `BANK_PROVIDER`, `BANK_API_BASE`, `BANK_API_TOKEN`, `BANK_ACCOUNT_ID`, `ZIBAL_ACCESS_TOKEN`, and `ZIBAL_ACCOUNT_NUMBER` are reserved for a future bank adapter. Bank statement ingestion and automated bank matching are not enabled.
- `LIVE_OPERATIONS_ENABLED` and `TON_LIVE_PAYOUTS_ENABLED` remain safety switches; do not enable them before the TON deposit and payout adapters pass a production review.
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

The reproducible schema is in `cloudflare/migrations/`. Apply migrations in order, including `0005_api_keys_and_webhook_delivery.sql`, before deploying code that uses the new columns.

## Wallet and payment boundaries

Merchant destination wallets are mainnet TON addresses. Memo/Comment is optional and stored separately. New wallets start as pending and require admin review. A verified wallet does not itself trigger an on-chain transfer.

A BluPal `payment.completed` callback is only a notification. The Worker performs a fresh server-to-server invoice lookup and verifies Live mode, PAID status, exact amounts and transaction ID. A verified fiat payment is not the same as a completed GRAM transfer.

Never commit bot tokens, BluPal credentials, API keys, webhook secrets, treasury signer material or bank credentials.
