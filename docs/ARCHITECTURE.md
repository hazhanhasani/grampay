# GRAM PAY — Architecture Baseline

## Product decisions
- Multi-merchant bank-transfer payment gateway with GRAM settlement.
- Asset symbol: **GRAM**. Network code: **TON** (The Open Network).
- Fiat collection provider: **BluPal** is the primary payment gateway; shared-account collection is reconciled against BluPal invoice IDs and transaction IDs.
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
- `POST /api/v1/merchant/invoices` — create a BluPal payment invoice from a locked GRAM price quote.
- `GET /api/v1/merchant/invoices` — list the authenticated merchant's invoices.
- `POST /api/v1/merchant/invoices/{id}/refresh` — server-side BluPal invoice status refresh.
- `POST /api/v1/webhooks/blupal` — provider callback, verified by a fresh server-to-server invoice lookup.
- `POST /api/v1/auth/telegram` — validate Telegram initData and issue a server session.
- `GET /api/v1/me` — current authenticated user.
- `GET /api/v1/admin/overview` — admin-only counts.
- `GET /api/v1/admin/settings` — admin-only non-secret settings.
- `GET /api/v1/admin/integrations` — admin-only provider readiness and missing integration checklist.
- `POST /api/v1/webhooks/telegram` — Telegram webhook receiver, guarded by its secret header.

## Implemented in the BluPal integration phase
- Server-side BluPal live invoice creation and invoice status lookup, using `X-API-Key` and the `BLUPAL_API_KEY` Worker secret.
- Integer Toman-to-Rial conversion and separate storage of BluPal's exact `final_amount` in Rial.
- Ten-minute internal GRAM quote lock, idempotency on the GRAM PAY side, webhook event hash/audit records, and server-to-server verification before a payment is marked received.
- Merchant invoice listing, refresh and payment-link display in the Mini App.

## Still fail-closed / not implemented
Authenticated Bitpin private order placement, TON treasury signing and payouts, automatic hourly conversion/settlement, bank statement ingestion independent of BluPal, merchant API-key/webhook management, and final ledger crediting. Real invoice issuance remains disabled until the entire conversion and payout chain is implemented, tested and explicitly enabled.
