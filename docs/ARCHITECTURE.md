# GRAM PAY — Architecture Baseline

## Product decisions
- Multi-merchant payment gateway with fiat collection and GRAM settlement on The Open Network (TON).
- Asset symbol: **GRAM**. Network code: **TON**.
- BluPal is the primary fiat invoice/collection provider. Customers use a GRAM PAY-owned checkout page; provider branding and hosted checkout URLs are never exposed.
- Bitpin is used only for the public GRAM/IRT market quote. No private Bitpin credentials, account access, orders or withdrawals are part of the design.
- Merchant integration is provided through scoped API keys and signed outgoing webhooks.
- The Telegram bot is the entry point to the Persian/English Mini App and supports account status, invoices, wallet and API deep links.
- Pricing: GRAM quote locked at invoice creation with finite expiry.
- Operating mode is `live_collection_manual_settlement` when the BluPal Live key, explicit collection switch and public Bitpin market configuration are present. Merchant invoices also require a verified destination wallet. The operator manually sends GRAM after provider-side payment verification and records the TON transaction hash. Automated TON deposits, signing and withdrawals are not part of this release.

## Cloudflare resources
- D1 database: `gram-pay-db`
- D1 UUID: `bc6337c8-a965-43c4-af5b-717c99d8361e`
- Worker: `gram-pay-api`
- D1 binding: `DB`
- Worker URL: https://gram-pay-api.hazhanhasani4268.workers.dev

## Security invariants
- Telegram Mini App initData is validated server-side with Telegram's HMAC procedure and a short auth_date window.
- Admin privileges are configured only through `ADMIN_TELEGRAM_IDS`.
- Merchant API keys are scoped to one active merchant, stored as hashes and shown only once.
- Outgoing webhook secrets are encrypted at rest and shown only on creation or rotation.
- Webhook payloads are signed with HMAC-SHA256 and delivery attempts are idempotently recorded.
- Toman amounts use integer Toman; GRAM uses integer nano-units; prices use integer micro-Toman per GRAM.
- Every balance-affecting write must have an idempotency key.
- Ledger entries are append-only; corrections use compensating journals.
- Fiat payment confirmation and on-chain GRAM transfer completion are separate states.

## Implemented API
- `GET /api/v1/public/market/gram` — public read-only GRAM/IRT market quote from Bitpin.
- `GET /pay/{token}` and `GET /api/v1/public/invoices/{token}` — GRAM PAY-branded checkout and payment status.
- `GET/POST /api/v1/merchant/wallets` — merchant TON destination wallet listing and registration with optional Memo/Comment.
- `GET/POST /api/v1/merchant/invoices` — merchant invoice listing and BluPal invoice creation.
- `POST /api/v1/merchant/invoices/{id}/refresh` — server-side BluPal status refresh.
- `GET/POST /api/v1/merchant/api-keys` and `POST /api/v1/merchant/api-keys/{id}/revoke` — scoped API key lifecycle.
- `GET/POST /api/v1/merchant/webhooks` — outgoing webhook endpoint management.
- `POST /api/v1/merchant/webhooks/{id}/rotate|disable` and `GET /api/v1/merchant/webhooks/{id}/deliveries` — webhook secret lifecycle and delivery history.
- `POST /api/v1/webhooks/blupal` — provider callback, verified by a fresh server-to-server invoice lookup.
- `POST /api/v1/auth/telegram` and `GET /api/v1/me` — Telegram session authentication.
- `POST /api/v1/webhooks/telegram` — Telegram update receiver.
- Admin endpoints for overview, merchant review, invoice listings, wallet review, integrations, audit logs and Telegram webhook setup.

## Implemented payment and integration behaviour
- BluPal Live invoice creation and status lookup are server-side.
- BluPal provider-hosted payment links are discarded; the customer remains on GRAM PAY checkout.
- BluPal callbacks are untrusted notifications; the Worker performs a fresh invoice lookup and checks Live mode, PAID status, exact amounts and transaction ID.
- Bitpin provides a public GRAM/IRT quote only. Invoice creation does not require Bitpin private trading or order-book depth.
- Merchant API keys use explicit scopes: `invoices:read`, `invoices:create`, `wallets:read`, `wallets:write`.
- Webhook delivery and pending BluPal invoice reconciliation run every minute. Outgoing webhooks use exponential retries, bounded attempts and HMAC-SHA256 signatures.
- Manual settlement is implemented: only an admin can record a unique TON transaction hash for a `bank_confirmed` invoice; the destination wallet and optional Memo/Comment are snapshotted at invoice creation.
- Telegram commands `/start`, `/help`, `/status`, `/invoice`, `/wallet` and `/api` open the correct Mini App workflow.

## Still fail-closed / not implemented
Automated TON deposit monitoring, Jetton transfer attribution, automated withdrawal signing, and on-chain balance indexing are not implemented. They are intentionally excluded from the manual-settlement release. The admin completion action records an operator-confirmed transaction hash; it does not independently inspect the blockchain or create an on-chain transfer. Never describe a fiat payment as GRAM delivered until the operator has actually sent GRAM and recorded the transaction hash.
