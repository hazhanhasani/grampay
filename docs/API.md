# GRAM PAY API

All routes return JSON unless the route serves the Mini App. The platform is in `production_setup_pending` mode. It does not create simulated invoices, payments, trades or payouts. Real financial operations remain blocked until all required integrations are implemented and verified.

## Public and authentication routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/` | Public | Custom GRAM PAY Mini App |
| GET | `/app` | Public | Mini App alias |
| GET | `/pay/{token}` | Public | GRAM PAY-branded customer checkout; no provider-hosted redirect |
| GET | `/api/v1/public/invoices/{token}` | Public | Read payment instructions and invoice status for an unguessable checkout token |
| GET | `/health` | Public | Worker and D1 health |
| GET | `/api/v1/status` | Public | Service identity and mode |
| GET | `/api/v1/public/config` | Public | Product settings and feature flags |
| GET | `/api/v1/public/market/gram` | Public | Read-only live GRAM/IRT order-book quote from Bitpin; tries the three official API domains only when a network-level failure occurs |
| POST | `/api/v1/auth/telegram` | Telegram initData | Validate Telegram launch data and issue a server session |
| GET | `/api/v1/me` | Bearer session | Current authenticated user |
| POST | `/api/v1/webhooks/telegram` | Telegram webhook secret | Store Telegram updates idempotently |
| POST | `/api/v1/webhooks/blupal` | Public provider callback; verified server-to-server | Re-query BluPal invoice status before recording a payment |

## Merchant onboarding routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/merchant/application` | Bearer session | Read the current user's application and approval status |
| POST | `/api/v1/merchant/application` | Bearer session | Submit or resubmit a merchant application |
| GET | `/api/v1/admin/merchant-applications` | Admin session | List applications for review |
| POST | `/api/v1/admin/merchant-applications/{id}/approve` | Admin session | Approve an application, create an active merchant and owner membership, and notify the applicant |
| POST | `/api/v1/admin/merchant-applications/{id}/reject` | Admin session | Reject an application with an optional review note and notify the applicant |

A newly authenticated Telegram account is not granted merchant access automatically. It must submit a merchant application and remain in a restricted pending state until an administrator approves it. Rejected applicants may edit and resubmit their application. Existing administrators and merchants with an active merchant membership bypass the application gate.

## Merchant wallet routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/merchant/wallets` | Active merchant membership | List the merchant's TON/GRAM destination wallets |
| POST | `/api/v1/merchant/wallets` | Owner/admin membership | Register a mainnet TON address with optional label and optional Memo/Comment |

Wallet addresses are checksum-validated (friendly bounceable/non-bounceable or raw workchain-0 format). New or reactivated addresses start as `pending`; an administrator must review and verify them before they can be used for payouts. The optional Memo/Comment is stored with the destination. It is not yet attached to an on-chain transfer because the TON payout adapter is still disabled.

## Merchant invoice routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/merchant/invoices` | Merchant session | List the merchant's invoices and live-readiness state |
| POST | `/api/v1/merchant/invoices` | Owner/admin/finance membership | Create a locally idempotent invoice and a GRAM PAY checkout token |
| POST | `/api/v1/merchant/invoices/{id}/refresh` | Merchant session | Re-query BluPal status for an invoice owned by the current merchant |

The request amount is supplied in integer Toman and converted to Rial (`amount_toman * 10`) for the server-side collection provider. The provider's hosted `payment_link` is deliberately discarded; it is never returned to the Mini App or customer. GRAM PAY creates its own random public checkout token and serves `/pay/{token}` from the Worker. That page displays only GRAM PAY branding, the destination card number and the exact Rial transfer amount. The provider's `final_amount` may include a random 0–999 Rial suffix; the exact integer must be paid as shown and the suffix is not added to the merchant's GRAM amount. The invoice quote is locked for ten minutes. Payments confirmed after the internal quote expiry are recorded for review rather than automatically converted.

## Admin wallet review routes

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/wallets` | List merchant destination wallets and review state |
| POST | `/api/v1/admin/wallets/{id}/verify` | Verify a pending destination after manual ownership review |
| POST | `/api/v1/admin/wallets/{id}/disable` | Disable a destination wallet |

## Central admin routes

All admin routes require an authenticated session whose role is `admin`.

The integration test endpoint never creates a test invoice, places an exchange order, broadcasts a TON transaction or changes a provider setting. BluPal is checked against the latest local provider invoice or an optional pre-existing live invoice ID saved as `BLUPAL_TEST_INVOICE_ID` in admin settings; Bitpin probes the official public markets endpoint to select a reachable official API domain, then performs one private API authentication and a wallet-list read without returning balances; TON checks the TON Center API v2 mainnet block endpoint with a read-only POST request and reports authentication, rate-limit and network-access failures separately. If no custom TON RPC URL is saved, the default is https://toncenter.com/api/v2. Telegram bot and webhook status is read through `/api/v1/admin/telegram/webhook`. Bank credentials remain informational until a bank adapter is implemented. Bitpin authentication is rate-limited to three requests per minute per IP and may reject requests when the API key's IP allow-list does not permit the Worker's outbound address.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/overview` | Operational counts and mode flags |
| GET | `/api/v1/admin/settings` | Non-secret system settings |
| GET | `/api/v1/admin/integrations` | Provider readiness, credential-presence flags and missing adapter checklist |
| POST | `/api/v1/admin/integrations/test` | Read-only connection checks for BluPal, Bitpin market data and TON Center mainnet RPC |
| GET | `/api/v1/admin/merchants` | Merchant directory |
| GET | `/api/v1/admin/invoices` | Invoice directory |
| GET | `/api/v1/admin/bank-transactions` | Bank transaction feed |
| GET | `/api/v1/admin/settlements` | Settlement batch directory |
| GET | `/api/v1/admin/audit-logs` | Audit event feed |
| GET | `/api/v1/admin/telegram/webhook` | Read bot identity, webhook and menu-button status |
| POST | `/api/v1/admin/telegram/webhook` | Verify `@grammpayrbot`, register the secure webhook, and configure the Mini App menu button and bot commands |

List endpoints return up to 100 latest records. Financial list endpoints remain read-only until the corresponding production write workflows are completed.

## Telegram authentication

Request body:

```json
{ "initData": "query_id=...&user=...&auth_date=...&hash=..." }
```

The Worker validates Telegram's HMAC signature, rejects duplicate fields, and rejects initData older than five minutes. A random server-side session token is returned only after successful validation. The token hash, not the plaintext token, is stored in D1.

## Current restrictions

- The public Bitpin market adapter reads the configured `GRAM_IRT` order book only. On DNS, connection or timeout failures it tries the official `api.bitpin.org`, `api.bitpin.ir` and `api.bitpin.market` hosts in order; it does not retry authentication or HTTP/API errors against alternate hosts. It does not place orders and returns an explicit error if that market is missing, suspended or has no valid book.

- BluPal live invoice creation is implemented but remains fail-closed until the live key, explicit collection switch, private Bitpin trading adapter, TON payout adapter and global live switch are all ready.
- Bank statement ingestion and automatic payment matching are not enabled.
- Live exchange orders and GRAM withdrawals are not enabled.
- The provider's `payment.completed` webhook is only a notification. The Worker performs a server-side invoice status lookup using its secret API key, then checks live mode, PAID status, original amount, exact final amount and transaction ID before updating the invoice.
- The provider documentation does not specify a signed webhook header. The callback body is therefore never accepted as proof of payment.
- No endpoint can place a Bitpin order or sign a TON payout in this release. The TON RPC test is read-only, sends `POST /api/v2/getMasterchainInfo`, uses an optional server-side `TON_RPC_API_KEY` secret, and defaults to TON Center mainnet if no custom URL is configured; the treasury private key is never used by the connection test. The UI displays the actual production-integration readiness state.
- Telegram login remains unavailable until `TELEGRAM_BOT_TOKEN` is configured as a Worker secret.
- Telegram webhook setup is available only to an authenticated admin and requires `TELEGRAM_WEBHOOK_SECRET` as a Worker secret.
- The admin setup endpoint verifies that the configured bot token belongs to `@grammpayrbot` before calling Telegram's `setWebhook`, `setChatMenuButton`, and `setMyCommands` methods.
- After webhook registration, private-chat `/start` and `/help` commands receive a Mini App launch button. Duplicate Telegram update IDs are ignored.
- Admin access requires the numeric Telegram user ID to be configured in the Worker secret `ADMIN_TELEGRAM_IDS`.


Bitpin private API diagnostics:
- A successful public market quote does not prove private authentication. The private check calls the official authenticate endpoint once and then performs a read-only wallet-list request; it never places an order or reads balances.
- HTTP 406 from the authenticate endpoint is classified as an authentication failure, not a network outage. Bitpin's authentication guidance maps 406 to an authentication error; check the API key/secret and the key's allowed source IPs.
- Cloudflare Workers' default outbound path is not a dedicated static egress IP. Do not whitelist broad shared Cloudflare ranges as a shortcut; use a fixed, controlled egress proxy or a supported dedicated egress IP if Bitpin requires IP allowlisting.
