# GRAM PAY API

All routes return JSON unless the route serves the Mini App. The platform is in `production_setup_pending` mode. It does not create simulated invoices, payments, trades or payouts. Real financial operations remain blocked until all required integrations are implemented and verified.

## Public and authentication routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/` | Public | Custom GRAM PAY Mini App |
| GET | `/app` | Public | Mini App alias |
| GET | `/health` | Public | Worker and D1 health |
| GET | `/api/v1/status` | Public | Service identity and mode |
| GET | `/api/v1/public/config` | Public | Product settings and feature flags |
| GET | `/api/v1/public/market/gram` | Public | Read-only live GRAM/IRT order-book quote from Bitpin; no market fallback is used |
| POST | `/api/v1/auth/telegram` | Telegram initData | Validate Telegram launch data and issue a server session |
| GET | `/api/v1/me` | Bearer session | Current authenticated user |
| POST | `/api/v1/webhooks/telegram` | Telegram webhook secret | Store Telegram updates idempotently |

## Merchant onboarding routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/merchant/application` | Bearer session | Read the current user's application and approval status |
| POST | `/api/v1/merchant/application` | Bearer session | Submit or resubmit a merchant application |
| GET | `/api/v1/admin/merchant-applications` | Admin session | List applications for review |
| POST | `/api/v1/admin/merchant-applications/{id}/approve` | Admin session | Approve an application, create an active merchant and owner membership, and notify the applicant |
| POST | `/api/v1/admin/merchant-applications/{id}/reject` | Admin session | Reject an application with an optional review note and notify the applicant |

A newly authenticated Telegram account is not granted merchant access automatically. It must submit a merchant application and remain in a restricted pending state until an administrator approves it. Rejected applicants may edit and resubmit their application. Existing administrators and merchants with an active merchant membership bypass the application gate.

## Central admin routes

All admin routes require an authenticated session whose role is `admin`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/overview` | Operational counts and mode flags |
| GET | `/api/v1/admin/settings` | Non-secret system settings |
| GET | `/api/v1/admin/integrations` | Provider readiness, credential-presence flags and missing adapter checklist |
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

- The public Bitpin market adapter reads the configured `GRAM_IRT` order book only. It does not place orders and returns an explicit error if that market is missing, suspended or has no valid book.

- Merchant invoice creation is not enabled.
- Bank statement ingestion and automatic payment matching are not enabled.
- Live exchange orders and GRAM withdrawals are not enabled.
- No endpoint can move customer funds in this release. The UI no longer presents a simulation mode; it displays the actual production-integration readiness state.
- Telegram login remains unavailable until `TELEGRAM_BOT_TOKEN` is configured as a Worker secret.
- Telegram webhook setup is available only to an authenticated admin and requires `TELEGRAM_WEBHOOK_SECRET` as a Worker secret.
- The admin setup endpoint verifies that the configured bot token belongs to `@grammpayrbot` before calling Telegram's `setWebhook`, `setChatMenuButton`, and `setMyCommands` methods.
- After webhook registration, private-chat `/start` and `/help` commands receive a Mini App launch button. Duplicate Telegram update IDs are ignored.
- Admin access requires the numeric Telegram user ID to be configured in the Worker secret `ADMIN_TELEGRAM_IDS`.
