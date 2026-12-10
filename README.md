# GRAM PAY

**GRAM PAY** is a Telegram Mini App payment platform foundation for multi-merchant bank collection and GRAM settlement on The Open Network (TON).

## Product baseline
- Asset: **GRAM**
- Network: **TON**
- Collection: shared bank account with verified bank transaction matching
- Settlement: hourly batches, isolated per merchant
- Pricing: invoice-time quote lock and reservation
- Revenue: service fee plus conversion spread
- Runtime: production setup pending; no dummy financial transactions are generated

## Repository
- `worker/src/index.js` — Cloudflare Worker API
- `worker/src/ui.js` — custom Persian/English Telegram Mini App
- `worker/src/checkout.js` — GRAM PAY-branded customer checkout page
- `worker/src/ton-address.js` — TON mainnet wallet validation and optional Memo/Comment normalization
- `worker/src/bitpin.js` — live, read-only GRAM market data adapter
- `worker/src/blupal.js` — server-side BluPal live invoice adapter
- `cloudflare/migrations/0003_blupal_primary_gateway.sql` — fiat invoice and webhook audit schema
- `cloudflare/migrations/0004_wallet_memo_and_gram_pay_checkout.sql` — optional wallet Memo/Comment and GRAM PAY checkout tokens
- `cloudflare/migrations/0001_initial.sql` — D1 schema baseline
- `docs/ARCHITECTURE.md` — architecture and security invariants
- `docs/API.md` — initial API contract
- `docs/SECURITY.md` — operational safety requirements

## Current infrastructure
- Cloudflare Worker: `gram-pay-api`
- Cloudflare D1: `gram-pay-db`
- D1 binding: `DB`

This deployment is **not yet accepting customer funds**. It does not simulate or fabricate financial transactions. The live Bitpin public market adapter and server-side fiat invoice adapter are implemented. Customers see only a GRAM PAY-branded checkout page with direct transfer details; the provider-hosted page and brand are not exposed. Merchant TON wallet registration with optional Memo/Comment and admin review is implemented. Live invoice issuance remains fail-closed until the live collection key, private Bitpin trading and TON treasury/payout adapters are completed, reviewed and enabled.

See [Worker setup](worker/README.md) for configuration.
