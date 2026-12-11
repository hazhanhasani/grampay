# GRAM PAY

**GRAM PAY** is a Telegram Mini App payment platform for merchants using GRAM on The Open Network (TON).

## Product baseline
- Asset: **GRAM**
- Network: **TON**
- Fiat collection: BluPal Live invoice API, rendered through a GRAM PAY-owned checkout page.
- Market pricing: Bitpin public GRAM/IRT market data only.
- Merchant integration: scoped API keys and signed outgoing webhooks.
- Telegram interface: Mini App plus bot commands for status, invoices, wallets and API.
- TON settlement: manual by design in this release. After BluPal verifies the fiat payment, the operator sends GRAM from an external TON wallet and records the transaction hash in the admin panel. Automated on-chain deposit detection and signing are not enabled.
- No simulated financial transactions or fabricated balances are generated.

## Repository
- `worker/src/index.js` — Cloudflare Worker API, Telegram webhook, merchant APIs and scheduled webhook delivery
- `worker/src/ui.js` — Persian/English Telegram Mini App
- `worker/src/checkout.js` — GRAM PAY-branded customer checkout page
- `worker/src/ton-address.js` — TON mainnet wallet validation and optional Memo/Comment normalization
- `worker/src/bitpin.js` — public GRAM market-data adapter only
- `worker/src/blupal.js` — server-side BluPal invoice and status adapter
- `cloudflare/migrations/` — ordered D1 schema migrations, including merchant API keys and webhook delivery
- `docs/ARCHITECTURE.md` — architecture and invariants
- `docs/API.md` — API key, invoice, wallet and webhook contract
- `docs/openapi.yaml` — machine-readable OpenAPI 3.1 contract for public and merchant API routes
- `docs/SECURITY.md` — operational security boundaries
- `docs/BLUPAL_INTEGRATION.md` — primary fiat gateway integration

## Current implementation state
The Worker supports Telegram authentication, merchant onboarding and admin review, GRAM PAY checkout, BluPal invoice creation/status verification, Bitpin public price lookup, merchant TON wallet registration, scoped merchant API keys, signed webhook endpoints and scheduled webhook retries.

Live invoice creation requires a BluPal Live key, the explicit `BLUPAL_LIVE_PAYMENTS_ENABLED` switch, a working public Bitpin GRAM/IRT quote and a verified merchant destination wallet. After server-side BluPal verification, an administrator manually sends the exact GRAM amount to the invoice's snapshotted TON address and records the transaction hash. The invoice is marked complete only after that admin action. Automated TON deposits, automated withdrawals and automatic balance crediting are intentionally out of scope. Before public launch, verify the BluPal key against an existing Live invoice, register the callback URL, and complete one controlled low-value end-to-end payment and manual transfer.

## Cloudflare resources
- Worker: `gram-pay-api`
- D1: `gram-pay-db`
- D1 binding: `DB`
- Worker URL: https://gram-pay-api.hazhanhasani4268.workers.dev

See [Worker setup](worker/README.md) for deployment and configuration.
