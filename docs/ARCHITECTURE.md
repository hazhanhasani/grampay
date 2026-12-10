# GRAM PAY — Architecture Baseline

## Product decisions
- Multi-merchant bank-transfer payment gateway with GRAM settlement.
- Asset symbol: **GRAM**. Network code: **TON** (The Open Network).
- Bank collection: shared account; matching requires a unique, verifiable bank/provider reference.
- Settlement cadence: hourly batches, isolated per merchant.
- Pricing: quote locked at invoice creation with finite expiry and inventory reservation.
- Revenue: service fee plus conversion spread.
- Initial operating mode: simulation only.

## Cloudflare resources
- D1 database: `gram-pay-db`
- D1 UUID: `bc6337c8-a965-43c4-af5b-717c99d8361e`
- Worker: `gram-pay-api`
- D1 binding: `DB`
- Worker URL: https://gram-pay-api.hazhanhasani4268.workers.dev
- Worker subdomain: `hazhanhasani4268`

## Security invariants
- Telegram Mini App initData is validated server-side using Telegram's HMAC procedure and a short auth_date window.
- Admin privileges are configured only through the Worker secret `ADMIN_TELEGRAM_IDS`.
- API keys are stored as hashes; plaintext secrets are shown only once when issued.
- Toman amounts use integer Toman; GRAM uses integer nano-units; prices use integer micro-Toman per GRAM.
- Every balance-affecting write must have an idempotency key.
- Ledger entries are append-only; corrections use compensating journals.
- Real bank verification, live exchange orders, and withdrawals are disabled in this bootstrap deployment.

## Initial API
- `GET /` — service status.
- `GET /health` — Worker and D1 health.
- `GET /api/v1/public/config` — public Mini App configuration.
- `POST /api/v1/auth/telegram` — validate Telegram initData and issue a server session.
- `GET /api/v1/me` — current authenticated user.
- `GET /api/v1/admin/overview` — admin-only counts.
- `GET /api/v1/admin/settings` — admin-only non-secret settings.
- `POST /api/v1/webhooks/telegram` — Telegram webhook receiver, guarded by its secret header.

## Not implemented yet
Bank statement ingestion, invoice creation/live quotes, Bitpin order placement, GRAM withdrawals, merchant KYC approval, and Mini App static frontend. These require provider access, legal/compliance approval, and end-to-end tests.
