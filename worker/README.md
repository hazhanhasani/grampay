# GRAM PAY API Worker

- Worker: `gram-pay-api`
- API base URL: https://gram-pay-api.hazhanhasani4268.workers.dev
- Health: https://gram-pay-api.hazhanhasani4268.workers.dev/health
- Public config: https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/public/config
- D1: `gram-pay-db`
- D1 binding: `DB`
- D1 UUID: `bc6337c8-a965-43c4-af5b-717c99d8361e`

The deployed Worker is in `production_setup_pending` mode. It does not fabricate simulated financial activity. It supports Telegram authentication, merchant onboarding, admin review, read-only Bitpin GRAM market data, merchant TON wallet registration, and a provider-neutral GRAM PAY checkout page. The fiat provider is called only from the Worker; the provider-hosted payment link is discarded and never sent to the browser. Live invoice issuance remains locked until the Bitpin trading and TON payout chain is implemented and enabled.

## Configure as Worker secrets/variables
- `TELEGRAM_BOT_TOKEN` — secret; never commit it.
- `TELEGRAM_WEBHOOK_SECRET` — secret header value for Telegram webhook validation.
- `ADMIN_TELEGRAM_IDS` — comma-separated numeric Telegram IDs authorized as admins.
- `ALLOWED_ORIGINS` — comma-separated exact origins for a separately hosted Mini App frontend.
- `BLUPAL_API_KEY` — secret; use a `blu_live_...` key only. Never expose it to the Mini App or commit it.
- `BLUPAL_LIVE_PAYMENTS_ENABLED` — non-secret boolean switch; keep `false` until the full automated conversion and payout chain has passed production approval.
- Callback/Webhook URL to register in the payment provider's API Key settings: `https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/webhooks/blupal`. This is a server-to-server notification endpoint, not a customer redirect.
- `BITPIN_API_KEY` and `BITPIN_SECRET_KEY` — private Bitpin credentials; do not paste them into chat.
- `BITPIN_API_BASE` — optional; must be `https://api.bitpin.org`, `https://api.bitpin.ir` or `https://api.bitpin.market`.
- `BITPIN_MARKET_SYMBOL` — optional; defaults to `GRAM_IRT`. The public quote endpoint validates the market on every request.
- `BANK_PROVIDER`, `ZIBAL_ACCESS_TOKEN`, `ZIBAL_ACCOUNT_NUMBER` — reserved for the selected bank adapter; do not set until that adapter is implemented.
- `TON_TREASURY_ADDRESS`, `TON_TREASURY_PRIVATE_KEY`, `TON_RPC_URL` — reserved for the TON treasury adapter; do not set until its signing and payout implementation is reviewed.
- `BITPIN_LIVE_TRADING_ENABLED` — reserved safety switch; keep disabled until the private Bitpin order adapter is implemented and verified.
- `TON_LIVE_PAYOUTS_ENABLED` — reserved safety switch; keep disabled until TON signing and payout controls are implemented and verified.
- `LIVE_OPERATIONS_ENABLED` — final safety switch; keep disabled until every provider and the production pilot are approved.

The Worker exposes `GET/POST /api/v1/merchant/wallets`, `GET/POST /api/v1/merchant/invoices`, `POST /api/v1/merchant/invoices/{id}/refresh`, `GET /api/v1/public/invoices/{token}`, and `POST /api/v1/webhooks/blupal`. Customers receive a GRAM PAY-owned `/pay/{token}` page with the exact transfer amount and destination card; they are not redirected to the provider checkout. Provider callbacks are verified by a fresh server-to-server invoice lookup. See `docs/BLUPAL_INTEGRATION.md`.

Never commit bot tokens, BluPal or Bitpin credentials, bank credentials, private keys, or webhook secrets.

The reproducible schema is in `cloudflare/migrations/`. Apply migrations in order.

TON wallet addresses can be registered by an approved merchant owner/admin. The optional Memo/Comment is stored with the destination; wallet records start as `pending` and require admin review before payout use. The TON payout adapter is not yet enabled.

New Telegram users must submit a merchant application before entering the main workspace. Applications are stored in `merchant_applications`; administrators review them from the **Merchants** section. Approval creates the merchant account and owner membership, then unlocks the Mini App for that Telegram account. Rejected applicants can update and resubmit their application.


## Live endpoints
- `GET /api/v1/public/market/gram` — read-only Bitpin order-book quote.
- `GET /api/v1/admin/integrations` — admin-only production integration checklist.
- `GET /api/v1/admin/wallets` and `POST /api/v1/admin/wallets/{id}/verify|disable` — admin wallet review.
