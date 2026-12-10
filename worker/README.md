# GRAM PAY API Worker

- Worker: `gram-pay-api`
- API base URL: https://gram-pay-api.hazhanhasani4268.workers.dev
- Health: https://gram-pay-api.hazhanhasani4268.workers.dev/health
- Public config: https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/public/config
- D1: `gram-pay-db`
- D1 binding: `DB`
- D1 UUID: `bc6337c8-a965-43c4-af5b-717c99d8361e`

The deployed Worker is simulation-only. It cannot verify bank payments, place live exchange orders, or withdraw assets.

## Configure later as Worker secrets/variables
- `TELEGRAM_BOT_TOKEN` — secret; never commit it.
- `TELEGRAM_WEBHOOK_SECRET` — secret header value for Telegram webhook validation.
- `ADMIN_TELEGRAM_IDS` — comma-separated numeric Telegram IDs authorized as admins.
- `ALLOWED_ORIGINS` — comma-separated exact origins for a separately hosted Mini App frontend.

Never commit bot tokens, Bitpin credentials, bank credentials, private keys, or webhook secrets.

The reproducible schema is in `cloudflare/migrations/`. Apply migrations in order.\n\nNew Telegram users must submit a merchant application before entering the main workspace. Applications are stored in `merchant_applications`; administrators review them from the **Merchants** section. Approval creates the merchant account and owner membership, then unlocks the Mini App for that Telegram account. Rejected applicants can update and resubmit their application.
