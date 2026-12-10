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
- `worker/src/bitpin.js` — live, read-only GRAM market data adapter
- `cloudflare/migrations/0001_initial.sql` — D1 schema baseline
- `docs/ARCHITECTURE.md` — architecture and security invariants
- `docs/API.md` — initial API contract
- `docs/SECURITY.md` — operational safety requirements

## Current infrastructure
- Cloudflare Worker: `gram-pay-api`
- Cloudflare D1: `gram-pay-db`
- D1 binding: `DB`

This deployment is **not yet accepting customer funds**. It does not simulate or fabricate financial transactions. The live Bitpin public market adapter is available, but bank ingestion, private exchange orders, treasury signing and payouts remain fail-closed until their provider adapters, credentials, compliance approval and end-to-end pilot are complete.

See [Worker setup](worker/README.md) for configuration.
