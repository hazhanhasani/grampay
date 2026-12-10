# GRAM PAY — Architecture Baseline

## Product decisions
- Multi-merchant bank-transfer payment gateway with GRAM settlement.
- Asset symbol: **GRAM**. Network code: **TON** (The Open Network).
- Bank collection: shared account; matching requires a unique, verifiable bank/provider reference.
- Settlement cadence: hourly batches, isolated per merchant.
- Pricing: quote locked at invoice creation with finite expiry and inventory reservation.
- Revenue: service fee plus conversion spread.
- Operating mode: production setup pending. No simulated financial records or dummy settlement results are created.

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
- Real bank verification, private exchange orders and on-chain payouts remain fail-closed until their provider adapters and credentials are verified.

## Initial API
- `GET /` — service status.
- `GET /health` — Worker and D1 health.
- `GET /api/v1/public/config` — public Mini App configuration.
- `GET /api/v1/public/market/gram` — live, read-only GRAM/IRT order-book quote from Bitpin; returns unavailable if the configured GRAM market is not listed or tradable.
- `POST /api/v1/auth/telegram` — validate Telegram initData and issue a server session.
- `GET /api/v1/me` — current authenticated user.
- `GET /api/v1/admin/overview` — admin-only counts.
- `GET /api/v1/admin/settings` — admin-only non-secret settings.
- `GET /api/v1/admin/integrations` — admin-only provider readiness and missing integration checklist.
- `POST /api/v1/webhooks/telegram` — Telegram webhook receiver, guarded by its secret header.

## Not implemented yet
Bank statement ingestion, invoice creation and quote reservation, authenticated Bitpin order placement, TON treasury signing and payouts, merchant API-key/webhook management, and settlement scheduling. These require a selected bank provider, Bitpin API credentials, a TON treasury implementation, legal/compliance approval, and end-to-end tests.
