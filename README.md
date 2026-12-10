# GRAM PAY

**GRAM PAY** is a Telegram Mini App payment platform foundation for multi-merchant bank collection and GRAM settlement on The Open Network (TON).

## Product baseline
- Asset: **GRAM**
- Network: **TON**
- Collection: shared bank account with verified bank transaction matching
- Settlement: hourly batches, isolated per merchant
- Pricing: invoice-time quote lock and reservation
- Revenue: service fee plus conversion spread
- Initial runtime: simulation only

## Repository
- `worker/src/index.js` — Cloudflare Worker API
- `worker/src/ui.js` — custom Persian/English Telegram Mini App
- `cloudflare/migrations/0001_initial.sql` — D1 schema baseline
- `docs/ARCHITECTURE.md` — architecture and security invariants
- `docs/API.md` — initial API contract
- `docs/SECURITY.md` — operational safety requirements

## Current infrastructure
- Cloudflare Worker: `gram-pay-api`
- Cloudflare D1: `gram-pay-db`
- D1 binding: `DB`

This initial deployment is not a live payment gateway. Bank verification, exchange orders, and withdrawals remain disabled until provider access, legal/compliance approval, and end-to-end testing are complete.

See [Worker setup](worker/README.md) for configuration.
