# GRAM PAY API Worker

- Worker: `gram-pay-api`
- API base URL: https://gram-pay-api.hazhanhasani4268.workers.dev
- Health: https://gram-pay-api.hazhanhasani4268.workers.dev/health
- Public config: https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/public/config
- D1: `gram-pay-db`
- D1 binding: `DB`
- D1 UUID: `bc6337c8-a965-43c4-af5b-717c99d8361e`

The deployed Worker is in `production_setup_pending` mode. It does not fabricate simulated financial activity. It currently supports Telegram authentication, merchant onboarding, admin review, provider-readiness reporting and a read-only Bitpin GRAM market quote. It cannot yet verify bank deposits, place private exchange orders or sign TON payouts.

## Configure as Worker secrets/variables
- `TELEGRAM_BOT_TOKEN` — secret; never commit it.
- `TELEGRAM_WEBHOOK_SECRET` — secret header value for Telegram webhook validation.
- `ADMIN_TELEGRAM_IDS` — comma-separated numeric Telegram IDs authorized as admins.
- `ALLOWED_ORIGINS` — comma-separated exact origins for a separately hosted Mini App frontend.
- `BITPIN_API_KEY` and `BITPIN_SECRET_KEY` — private Bitpin credentials; do not paste them into chat.
- `BITPIN_API_BASE` — optional; must be `https://api.bitpin.org`, `https://api.bitpin.ir` or `https://api.bitpin.market`.
- `BITPIN_MARKET_SYMBOL` — optional; defaults to `GRAM_IRT`. The public quote endpoint validates the market on every request.
- `BANK_PROVIDER`, `ZIBAL_ACCESS_TOKEN`, `ZIBAL_ACCOUNT_NUMBER` — reserved for the selected bank adapter; do not set until that adapter is implemented.
- `TON_TREASURY_ADDRESS`, `TON_TREASURY_PRIVATE_KEY`, `TON_RPC_URL` — reserved for the TON treasury adapter; do not set until its signing and payout implementation is reviewed.
- `LIVE_OPERATIONS_ENABLED` — final safety switch; keep disabled until every provider and the production pilot are approved.

Never commit bot tokens, Bitpin credentials, bank credentials, private keys, or webhook secrets.

The reproducible schema is in `cloudflare/migrations/`. Apply migrations in order.

New Telegram users must submit a merchant application before entering the main workspace. Applications are stored in `merchant_applications`; administrators review them from the **Merchants** section. Approval creates the merchant account and owner membership, then unlocks the Mini App for that Telegram account. Rejected applicants can update and resubmit their application.


## Live endpoints
- `GET /api/v1/public/market/gram` — read-only Bitpin order-book quote.
- `GET /api/v1/admin/integrations` — admin-only production integration checklist.
