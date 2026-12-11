# GRAM PAY API

**Production base URL:** `https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1`

All routes return JSON unless the route serves the Mini App. The operating mode is derived from the actual configuration. Live fiat collection uses BluPal; Bitpin is a public GRAM/IRT price source only; GRAM transfers to merchants are performed manually by an administrator after provider-side payment verification.

## Public and authentication routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/` | Public | GRAM PAY Mini App |
| GET | `/app` | Public | Mini App alias |
| GET | `/pay/{token}` | Public | GRAM PAY-branded customer payment page |
| GET | `/api/v1/public/invoices/{token}` | Public | Read invoice instructions and payment status |
| GET | `/health` | Public | Worker and D1 health |
| GET | `/api/v1` | Public | API root and documentation link |
| GET | `/api/v1/status` | Public | Service identity and mode |
| GET | `/api/v1/webhooks/blupal` | Public | Read-only callback health check; actual callbacks use POST |
| GET | `/api/v1/public/config` | Public | Public feature flags |
| GET | `/api/v1/public/market/gram` | Public | Read-only GRAM/IRT market quote from Bitpin |
| POST | `/api/v1/auth/telegram` | Telegram initData | Validate Telegram launch data and issue a session |
| GET | `/api/v1/me` | Bearer session | Current authenticated user |
| POST | `/api/v1/webhooks/telegram` | Telegram webhook secret | Process Telegram updates idempotently |
| POST | `/api/v1/webhooks/blupal` | Provider callback | Re-query BluPal server-side before recording payment |

## Telegram bot commands

The bot menu exposes `/start`, `/help`, `/status`, `/invoice`, `/wallet`, and `/api`. The invoice, wallet and API commands open the corresponding Mini App page directly. `/status` reports the account and merchant-application state without exposing financial secrets.

## Merchant API key management

API keys can be created and managed only from an authenticated merchant-owner or merchant-admin Mini App session. A key is returned once at creation; only its SHA-256 hash and short prefix are stored.

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/merchant/api-keys` | Owner/admin session | List keys without revealing secrets |
| POST | `/api/v1/merchant/api-keys` | Owner/admin session | Create a scoped API key |
| POST | `/api/v1/merchant/api-keys/{id}/revoke` | Owner/admin session | Revoke a key immediately |

Create request:

```json
{
  "label": "Main shop",
  "scopes": ["invoices:read", "invoices:create"],
  "expires_in_days": 90
}
```

Allowed scopes are `invoices:read`, `invoices:create`, `wallets:read`, and `wallets:write`. Expiration must be between 1 and 365 days. Each merchant may have at most 10 active keys.

Use a key on server-to-server requests:

```http
Authorization: Bearer gp_live_<secret>
```

The same key may also be sent as `X-API-Key`. A key can access only its own merchant's resources and only the scopes assigned at creation. Revoked, expired, inactive-user, or inactive-membership keys are rejected.

## Merchant wallet routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/merchant/wallets` | Merchant session or `wallets:read` key | List destination wallets |
| POST | `/api/v1/merchant/wallets` | Owner/admin session or `wallets:write` key | Register a TON destination with optional Memo/Comment |

Wallet addresses are validated as mainnet TON addresses. Memo/Comment is optional and stored separately. New destinations remain pending until admin review. Registering a destination does not itself send a transaction.

## Merchant invoice routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/merchant/invoices` | Merchant session or `invoices:read` key | List invoices and current invoice-creation availability |
| GET | `/api/v1/merchant/balance` | Merchant session or `invoices:read` key | Read net GRAM balance and the ledger-backed fee breakdown |
| GET | `/api/v1/merchant/invoices/{id}` | Merchant session or `invoices:read` key | Retrieve one invoice and its GRAM PAY checkout URL |
| POST | `/api/v1/merchant/invoices` | Owner/admin/finance session or `invoices:create` key | Create a BluPal collection invoice and GRAM PAY checkout token |
| POST | `/api/v1/merchant/invoices/{id}/refresh` | Merchant session or `invoices:read` key | Re-query provider status |

Create request:

```json
{
  "amount_toman": 250000,
  "idempotency_key": "order-2026-000001",
  "external_id": "order-2026-000001"
}
```

The request amount is integer Toman and is converted to Rial for BluPal. Bitpin's `IRT` market quote is denominated in Toman, not Rial. GRAM PAY stores that price as integer micro-Toman (`price × 10^6`) and the resulting GRAM amount as nano-GRAM (`GRAM × 10^9`); the Rial conversion is applied only to the BluPal invoice amount. Send an `Idempotency-Key` HTTP header for safe retries; `idempotency_key` in the JSON body is also supported. Keys must be 8–128 characters using letters, numbers, dot, underscore, colon or hyphen. Reusing a key with a different amount or `external_id` returns HTTP 409; a concurrent retry with the same payload returns the original local invoice. `order_id` is accepted as an alias for `external_id` and is used as the idempotency key if no explicit key is supplied. The response includes a `checkout_url` on the GRAM PAY domain. GRAM PAY snapshots the public Bitpin market price and the merchant’s currently verified default TON destination wallet when the invoice is created. The wallet address and optional Memo/Comment are copied onto the invoice so later wallet edits cannot silently redirect an existing payout. Invoice creation is blocked until the merchant has a verified destination wallet. Bitpin is used only as a public price source; no Bitpin private API credentials, account access, orders, deposits or withdrawals are used.

Live invoice creation requires a valid BluPal Live API key, a successful read-only status check against an existing Live BluPal invoice, the explicit `BLUPAL_LIVE_PAYMENTS_ENABLED` switch, a valid Bitpin public market configuration, and a verified merchant destination wallet. It does not depend on a direct bank adapter, Bitpin private trading, a TON treasury private key, or automated TON signing. The provider-hosted payment link is discarded. Customers see only GRAM PAY branding, the exact payment amount and the payment destination on the GRAM PAY checkout page.

BluPal callbacks are notifications, not proof of payment. The Worker fetches the provider invoice directly and checks live mode, PAID status, original/final amount and provider transaction ID. A payment confirmed after the locked GRAM quote expires is moved to review. A `bank_confirmed` invoice means the fiat payment was verified; it does not mean GRAM has already been transferred on-chain. The platform operator sends GRAM manually to the invoice’s snapshotted wallet, then records the TON transaction hash through the admin-only manual payout endpoint. Only then does the invoice become `completed`.

## Merchant webhook management

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/merchant/webhooks` | Owner/admin session | List endpoints and delivery counts |
| POST | `/api/v1/merchant/webhooks` | Owner/admin session | Create an HTTPS endpoint |
| POST | `/api/v1/merchant/webhooks/{id}/rotate` | Owner/admin session | Rotate the signing secret |
| POST | `/api/v1/merchant/webhooks/{id}/disable` | Owner/admin session | Disable an endpoint |
| GET | `/api/v1/merchant/webhooks/{id}/deliveries` | Owner/admin session | Read delivery history |

Supported events:

- `invoice.created`
- `invoice.payment_confirmed`
- `invoice.payment_review`
- `invoice.expired`
- `invoice.gram_sent` — emitted after an administrator records the manually completed TON transfer.

The signing secret is displayed only at endpoint creation or rotation. It is encrypted at rest. The Worker sends the raw JSON event body with these headers:

| Header | Meaning |
|---|---|
| `X-GRAM-PAY-Event` | Event type |
| `X-GRAM-PAY-Delivery` | Unique event ID |
| `X-GRAM-PAY-Timestamp` | Unix timestamp in seconds |
| `X-GRAM-PAY-Signature` | `sha256=<hex>` HMAC-SHA256 signature |

Signature input:

```text
HMAC_SHA256(webhook_secret, timestamp + "." + raw_request_body)
```

Consumers must verify the signature against the exact raw request body, enforce a short timestamp tolerance, and deduplicate by `X-GRAM-PAY-Delivery`. Deliveries are attempted by a one-minute scheduled Worker, retried with exponential backoff, and stopped after eight attempts. The same schedule also polls pending BluPal invoices, rechecks their provider status, and reconciles verified payment callbacks if a webhook is delayed or missed. Only public HTTPS hostnames are accepted; redirects, IP-literal hosts, localhost and local/internal suffixes are rejected.

## Admin routes

All admin routes require a Telegram-authenticated session whose role is `admin`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/overview` | Operational counts and mode flags |
| GET | `/api/v1/admin/settings` | Non-secret system settings |
| GET | `/api/v1/admin/integrations` | Provider readiness and credential-presence flags |
| GET | `/api/v1/admin/integrations/config` | Read non-secret configuration and secret-presence flags |
| PUT | `/api/v1/admin/integrations/config` | Save provider settings and encrypted secrets |
| POST | `/api/v1/admin/integrations/test` | Read-only provider connectivity checks |
| GET | `/api/v1/admin/telegram/webhook` | Read bot identity, webhook and menu-button status |
| POST | `/api/v1/admin/telegram/webhook` | Register secure webhook, Mini App menu button and bot commands |
| GET | `/api/v1/admin/merchants` | Merchant directory |
| GET | `/api/v1/admin/invoices` | Invoice directory, payout destination and manual transfer status |
| POST | `/api/v1/admin/invoices/{id}/manual-payout` | Record the actual manual transfer, exchange/withdrawal/network fees and net GRAM sent to the snapshotted destination |
| GET | `/api/v1/admin/bank-transactions` | Bank transaction feed |
| GET | `/api/v1/admin/settlements` | Settlement batch directory |
| GET | `/api/v1/admin/audit-logs` | Audit event feed |

The Bitpin test reads only the public GRAM/IRT market. BluPal testing is read-only: it checks an existing invoice ID when configured or locally available; otherwise it probes a non-existent invoice ID and expects `not_found` without creating a payment. TON RPC testing reads the mainnet masterchain block only and is optional for manual settlement; it does not sign or broadcast transactions.

## Telegram authentication

Request body:

```json
{ "initData": "query_id=...&user=...&auth_date=...&hash=..." }
```

The Worker validates Telegram's HMAC signature, rejects duplicate fields and rejects initData older than five minutes. A random server-side session token is returned only after successful validation. The token hash, not the plaintext token, is stored in D1.

## Current operational boundaries

- Bitpin is public-market-data-only.
- BluPal can create live collection invoices after its Live key and explicit invoice switch are enabled.
- Fiat payment confirmation is obtained by re-querying the BluPal invoice API; a separate bank-statement adapter is not required for this payment flow.
- TON deposits and withdrawals are handled manually outside GRAM PAY. The admin endpoint records the resulting TON transaction hash after the operator has sent GRAM. The Worker does not sign or broadcast the transfer.
- No Bitpin private API key or secret is required or used.
- The provider's payment webhook never changes invoice state by itself; the Worker performs a server-side invoice status lookup first.
- Admin access requires the numeric Telegram user ID to be configured in the Worker secret `ADMIN_TELEGRAM_IDS`.


## Merchant GRAM balance and manual settlement costs

`GET /api/v1/merchant/balance` requires the `invoices:read` scope and returns the signed ledger balance in nano-GRAM together with gross quoted GRAM, GRAM PAY service-fee and spread equivalents, actual exchange/withdrawal/network/fiat-collection/other fees recorded by an administrator, net GRAM sent, and confirmed invoices still awaiting manual settlement.

All GRAM amounts in the response are integer nano-GRAM strings. The displayed net balance is derived from posted double-entry ledger transactions; it is not inferred from the invoice list.

The admin manual payout endpoint accepts decimal GRAM values with up to 9 fractional digits:

```json
{
  "tx_hash": "TON_TRANSACTION_HASH",
  "exchange_fee_gram": "0.001",
  "withdrawal_fee_gram": "0.002",
  "network_fee_gram": "0.0005",
  "fiat_payment_fee_gram": "0.0002",
  "network_fee_ton": "0.003",
  "other_fee_gram": "0",
  "notes": "Actual fees confirmed from the exchange and TON transfer"
}
```

- The operator must enter the GRAM-equivalent amount of each fee that is deducted from the merchant's GRAM balance.
- `network_fee_ton` is an additional audit value in TON. If it is non-zero, `network_fee_gram` must also contain the GRAM equivalent to deduct.
- `fiat_payment_fee_gram` records any actual BluPal/bank collection cost charged to the merchant, expressed as a GRAM equivalent. Leave it at zero when the fee is borne by the customer or no merchant-side fee applies.
- The amount recorded as `manual_payouts.gram_amount_nano` and sent to the merchant wallet is the invoice's merchant amount after GRAM PAY service fee/spread and after the entered operational fees.
- GRAM PAY service fee and spread are already reflected in the invoice quote and are not deducted a second time during payout.
- Bitpin remains public market-data-only. The Worker does not place Bitpin orders or initiate TON transfers.
