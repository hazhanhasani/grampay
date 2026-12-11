# GRAM PAY Developer API

**API version:** v1  
**Production API base URL:** `https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1`  
**Customer checkout origin:** `https://gram-pay-api.hazhanhasani4268.workers.dev`  
**OpenAPI contract:** [`docs/openapi.yaml`](./openapi.yaml)

This document describes the API implemented by the production Worker. It is an integration contract, not a roadmap. Endpoints, scopes, payloads and operational boundaries below are intentionally limited to behavior present in the current code.

---

## 1. Product and settlement model

GRAM PAY is a multi-merchant payment gateway with:

- **Fiat collection:** BluPal Live invoice API.
- **Market reference:** Bitpin public GRAM/IRT market data only.
- **Customer experience:** a GRAM PAY-branded checkout page. The BluPal hosted payment URL is discarded and is not exposed to the customer.
- **Merchant integration:** scoped API keys and signed outgoing webhooks.
- **Asset/network:** GRAM on The Open Network (TON).
- **Settlement:** manual. After BluPal verifies the fiat payment, an authorized operator sends GRAM from an external TON wallet and records the transaction hash in the admin panel.

Bitpin is not used for authentication, trading, orders, deposits or withdrawals. GRAM PAY does not hold a TON signing key and does not sign or broadcast merchant transfers. A `bank_confirmed` invoice means the fiat payment has been verified; it does **not** mean GRAM has already been sent. An invoice becomes `completed` only after the administrator records the manual transfer.

## 2. Quick start

1. **Complete merchant onboarding.** A merchant account must be approved and active.
2. **Register a TON destination wallet.** Submit a mainnet address through the merchant wallet page. The wallet starts as `pending`; invoice creation requires a wallet whose status is `verified`.
3. **Create an API key.** In Developer Portal, create a key with only the scopes required by your integration. The full secret is shown once.
4. **Store the key on your backend.** Never put it in browser JavaScript, a mobile app bundle, a public repository or client-visible HTML.
5. **Make a read request.** Start with `GET /merchant/balance` or `GET /merchant/wallets`.
6. **Create an invoice.** Send an integer Toman amount and a unique idempotency key from your server.
7. **Send the customer to the returned `checkout_url`.** The customer pays on the GRAM PAY page.
8. **Process webhooks and reconcile status.** Verify every webhook signature and use the invoice detail/refresh endpoints as a recovery path.
9. **Wait for manual GRAM settlement.** Do not treat fiat payment confirmation as on-chain delivery.

### Production readiness

Live invoice creation is enabled only when the Worker has a BluPal Live API key, the explicit `BLUPAL_LIVE_PAYMENTS_ENABLED` switch, a successful read-only verification against an existing Live BluPal invoice, a valid public Bitpin market configuration, and a verified merchant destination wallet. If any gate is missing, invoice creation returns `503 blupal_invoice_creation_not_ready` or a wallet-specific conflict.

## 3. Environments, base URL and request conventions

There is one production API in this release. No public sandbox payment environment or simulated financial transaction is provided.

| Item | Value |
|---|---|
| API base URL | `https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1` |
| Customer checkout | `https://gram-pay-api.hazhanhasani4268.workers.dev/pay/{token}` |
| Format | JSON, UTF-8 |
| Transport | HTTPS |
| API version | `v1` |
| Asset | `GRAM` |
| Network | `TON` |
| Fiat input unit | Integer Toman |
| BluPal payment unit | Rial (Toman × 10) |

For JSON requests send:

```http
Content-Type: application/json
Accept: application/json
```

All API routes return JSON except the customer checkout page and the root Mini App routes. Timestamps are ISO-8601 UTC strings unless a field explicitly says Unix seconds.

### Amount and precision rules

- `amount_toman` is an integer number of Toman. Do not send Rial in this field.
- BluPal's invoice amount is expressed in Rial; GRAM PAY converts Toman to Rial by multiplying by 10.
- Bitpin's `IRT` quote is treated as Toman for GRAM pricing. It is not converted to Rial for the market calculation.
- Market prices are stored internally as integer micro-Toman per GRAM (`price × 10^6`).
- GRAM quantities are stored in nano-GRAM (`GRAM × 10^9`).
- The balance endpoint serializes nano-unit values as decimal strings to preserve integer precision. Invoice fields ending in `_nano` are integer base-unit values and may be serialized as JSON numbers.
- Do not use floating-point arithmetic to calculate or mutate a financial amount in your own system. Preserve the integer values returned by the API.

## 4. Authentication

### 4.1 Merchant API keys

Create API keys from the authenticated merchant Developer Portal. A key has the form:

```text
gp_live_<64 hexadecimal characters>
```

Send it on server-to-server calls using either supported form:

```http
Authorization: Bearer gp_live_YOUR_API_KEY
```

or:

```http
X-API-Key: gp_live_YOUR_API_KEY
```

The `Authorization` header takes precedence when it contains a Bearer value. The Worker accepts a key only while the key is active and unexpired and its creator, merchant and membership remain active. Each key is bound to one merchant and only the scopes assigned when it was created.

Security properties:

- The full secret is returned only once, at creation.
- The database stores a SHA-256 hash and a short display prefix, not the plaintext key.
- Keys expire in 1–365 days (default: 90 days).
- A merchant can have at most 10 active keys.
- An owner or admin can revoke a key immediately.
- API keys cannot create, list, revoke or rotate other API keys.
- Key management endpoints require an interactive owner/admin session, not an API key.

### 4.2 Interactive Telegram session

The Mini App uses Telegram Web App `initData` to establish an authenticated session:

```http
POST /api/v1/auth/telegram
Content-Type: application/json

{
  "initData": "query_id=...&user=...&auth_date=...&hash=..."
}
```

The Worker validates Telegram's HMAC signature, rejects duplicate fields and rejects `initData` older than five minutes. On success it returns a session token and sets the secure, HttpOnly `gp_session` cookie. The cookie is used by the Mini App for interactive account operations. Do not use a merchant API key for the interactive key/webhook management endpoints.

`GET /api/v1/me` returns the current session user. `POST /api/v1/auth/logout` ends the interactive session.

### 4.3 API scopes

| Scope | Allowed merchant API operations |
|---|---|
| `invoices:read` | List invoices, read one invoice, refresh a BluPal invoice status, read the merchant GRAM balance |
| `invoices:create` | Create a merchant invoice |
| `wallets:read` | List merchant destination wallets |
| `wallets:write` | Register or update a merchant destination wallet |

Use the minimum required scopes. A key with `invoices:read` cannot create invoices. A key with `wallets:write` cannot read invoice data unless it also has `invoices:read`.

The following operations require an interactive merchant-owner/admin session and are not available through API keys:

- List/create/revoke API keys.
- List/create/rotate/disable webhook endpoints and read their delivery history.

Invoice creation with an interactive session additionally requires owner, admin or finance membership. API keys with `invoices:create` are authorized by their scope.

### 4.4 Telegram authentication and merchant onboarding

### `GET /api/v1/merchant/application`

Requires an interactive Telegram Mini App session. Returns whether the current user is approved as a merchant and, when applicable, the current application record.

### `POST /api/v1/merchant/application`

Requires an interactive Telegram Mini App session. Request fields:

| Field | Validation |
|---|---|
| `store_name` | Required, 2–100 characters |
| `support_username` | Required Telegram username or `t.me`/`telegram.me` profile URL |
| `bot_username` | Optional Telegram username or profile URL |
| `channel_username` | Optional Telegram username or profile URL |
| `website_url` | Optional HTTP/HTTPS URL, maximum 200 characters |
| `referral_code` | Optional, maximum 40 characters; letters, digits, underscore and hyphen |
| `daily_revenue_band` | One of `1_2m`, `2_5m`, `5_20m`, `20_50m`, `50_100m` |

An application already pending or approved cannot be submitted again. A rejected applicant may resubmit. Approval or rejection is performed by an administrator.

Telegram bot commands: `/start`, `/help`, `/status`, `/invoice`, `/wallet` and `/api`. Invoice, wallet and API commands open the corresponding Mini App workflow.


## 5. Idempotency and safe retries

Invoice creation is merchant-scoped and idempotent. Supply a unique key for each logical order:

```http
Idempotency-Key: order-2026-000001
```

You may instead send `idempotency_key` in the JSON body. If neither is supplied, GRAM PAY uses `external_id` (or its alias `order_id`) as the idempotency key.

Validation:

- 8–128 characters.
- Allowed characters: letters, digits, dot, underscore, colon and hyphen.
- The same key and same amount/external ID returns the original local invoice.
- Reusing a key with a different amount or external ID returns HTTP `409`.
- A repeated external ID under the same merchant returns HTTP `409`.
- A concurrent retry with the same payload returns the original invoice when the first request has already created it.

**Important provider boundary:** BluPal's create-invoice endpoint does not document provider-side idempotency. If a timeout or server error leaves the provider outcome unknown, GRAM PAY places the local invoice under review and does not blindly create another BluPal invoice. Reuse the same idempotency key to retrieve the known local result; do not generate a new key to bypass an unknown outcome.

## 6. Public endpoints

Public endpoints do not require a merchant API key.

### `GET /health`

Checks Worker and D1 connectivity.

Successful response:

```json
{
  "ok": true,
  "service": "gram-pay-api",
  "database": "connected"
}
```

Returns HTTP `503` if the database health check fails.

### `GET /api/v1`

Returns the service descriptor, API version, status and health URLs, documentation URL and settlement model.

### `GET /api/v1/status`

Returns service status and operating mode. Current mode values are:

- `live_collection_manual_settlement`
- `production_setup_pending`

The mode describes configuration readiness, not whether an individual invoice has been paid.

### `GET /api/v1/public/config`

Returns public product metadata and feature flags, including the asset/network identifiers, supported interface languages/themes, operating mode and whether invoice creation is currently enabled.

### `GET /api/v1/public/market/gram`

Returns the public GRAM/IRT quote read from Bitpin. The response is read-only and contains:

| Field | Meaning |
|---|---|
| `provider` | `bitpin` |
| `symbol` | Configured market symbol, normally `GRAM_IRT` |
| `asset_symbol` | `GRAM` |
| `network_code` | `TON` |
| `quote_currency` | `IRT` |
| `buy_price` | First valid ask level used as the invoice reference price |
| `sell_price` | First valid bid level |
| `buy_depth`, `sell_depth` | Corresponding displayed order-book quantities |
| `observed_at` | Quote observation time |

The endpoint may return HTTP `503` when the market is unavailable, suspended, malformed or does not provide a valid two-sided order book. The endpoint does not place orders or access a Bitpin account.

### `GET /api/v1/public/invoices/{token}`

Reads the customer-facing payment state for a 32-character public invoice token. It returns only the payment instructions needed by the GRAM PAY checkout page. Card details and the exact Rial amount are returned only while the invoice is payable.

Public invoice status values:

- `pending` — payment instructions are available and the quote has not expired.
- `paid` — fiat payment is verified by BluPal.
- `review` — the payment or quote requires manual review.
- `expired` — the provider invoice or quote has expired.
- `cancelled` — the provider invoice was cancelled.
- `unavailable` — the invoice cannot currently be paid.

The response also includes `gram_delivery_status`: `not_paid`, `manual_pending` or `sent`. A `paid` status does not mean GRAM has been transferred; `sent` is shown only after the admin records the manual transfer.

### Customer checkout page

`GET /pay/{token}` serves the GRAM PAY-branded customer payment page. The customer is not redirected to BluPal and is not given the provider-hosted payment URL.

## 7. Merchant wallet endpoints

### `GET /api/v1/merchant/wallets`

**Required scope:** `wallets:read`

Returns the merchant's GRAM destination wallets:

```json
{
  "ok": true,
  "wallets": [
    {
      "id": "WALLET_UUID",
      "address": "TON_MAINNET_ADDRESS",
      "label": "Primary wallet",
      "memo": null,
      "is_default": true,
      "status": "verified",
      "verified_at": "2026-12-11T00:00:00.000Z",
      "created_at": "2026-12-10T00:00:00.000Z"
    }
  ]
}
```

Wallet status is `pending`, `verified` or `disabled`. Only a verified wallet is eligible to be snapshotted onto a new invoice.

### `POST /api/v1/merchant/wallets`

**Required scope:** `wallets:write`

Request:

```json
{
  "address": "TON_MAINNET_ADDRESS",
  "label": "Primary wallet",
  "memo": "optional-comment"
}
```

| Field | Required | Validation |
|---|---:|---|
| `address` | Yes | Valid TON mainnet friendly address or raw workchain-0 address with valid structure/checksum |
| `label` | No | Up to 50 characters; control characters are rejected |
| `memo` | No | Up to 128 characters; control characters are rejected |

Memo/Comment is optional; send `null` or omit it when not needed. It is stored separately from the address.

A newly registered wallet is returned with status `pending` and requires admin review. Registering a wallet does not send a transaction and does not prove ownership of the address. A maximum of 10 non-disabled wallets is allowed per merchant. Re-submitting an existing disabled address returns it to pending review; submitting an existing active address updates its label/memo.

New wallet response (HTTP `201`):

```json
{
  "ok": true,
  "duplicate": false,
  "wallet": {
    "id": "WALLET_UUID",
    "address": "TON_MAINNET_ADDRESS",
    "label": "Primary wallet",
    "memo": null,
    "is_default": true,
    "status": "pending",
    "verified_at": null,
    "created_at": "2026-12-11T00:00:00.000Z"
  }
}
```

## 8. Merchant invoice endpoints

### `POST /api/v1/merchant/invoices`

**Required scope:** `invoices:create`

Creates a BluPal Live collection invoice and a GRAM PAY customer checkout URL.

Request:

```http
POST /api/v1/merchant/invoices
Authorization: Bearer gp_live_YOUR_API_KEY
Content-Type: application/json
Idempotency-Key: order-2026-000001
```

```json
{
  "amount_toman": 250000,
  "external_id": "order-2026-000001"
}
```

| Field | Required | Validation / behavior |
|---|---:|---|
| `amount_toman` | Yes | Positive safe integer; must be within the merchant's configured invoice limits |
| `external_id` | No | Up to 100 characters; letters, digits, dot, underscore, colon and hyphen |
| `order_id` | No | Alias for `external_id` |
| `idempotency_key` | Conditional | 8–128 allowed characters; may be sent in the header instead |

The effective minimum is at least 10,000 Toman and uses the merchant's configured minimum (50,000 Toman when no merchant value is configured). The effective maximum is capped at 50,000,000 Toman and also respects the merchant's configured maximum.

Before contacting BluPal, GRAM PAY:

1. Checks the invoice amount and idempotency constraints.
2. Requires a verified merchant destination wallet.
3. Reads the public Bitpin GRAM/IRT order book and uses the first valid ask as the reference price.
4. Applies the merchant's service fee and spread configuration.
5. Locks the GRAM quote for ten minutes.
6. Snapshots the verified destination wallet address and optional Memo/Comment onto the invoice.

The amount sent to BluPal is `amount_toman × 10` in Rial. The provider's final payable amount may be higher than the original Rial amount because of the provider's payment fee. GRAM PAY uses the exact provider-confirmed final amount on its own checkout page. The random Rial matching suffix is not added to the merchant's GRAM entitlement.

Successful response (HTTP `201`):

```json
{
  "ok": true,
  "invoice": {
    "id": "INVOICE_UUID",
    "external_id": "order-2026-000001",
    "amount_toman": 250000,
    "asset_symbol": "GRAM",
    "network_code": "TON",
    "gram_amount_nano": 1234567890,
    "status": "waiting_for_bank",
    "quote_expires_at": "2026-12-11T07:10:00.000Z",
    "checkout_token": "32_CHARACTER_PUBLIC_TOKEN",
    "checkout_url": "https://gram-pay-api.hazhanhasani4268.workers.dev/pay/32_CHARACTER_PUBLIC_TOKEN",
    "can_refresh": true,
    "card_number": "0000000000000000",
    "final_amount_irr": 2500000,
    "created_at": "2026-12-11T07:00:00.000Z"
  }
}
```

The values above are illustrative placeholders, not a live quote or a payment instruction. The complete invoice object may also contain fee breakdown, expiry, wallet snapshot and payout fields.

Possible create outcomes:

| HTTP | Error / result | Meaning |
|---:|---|---|
| `201` | `ok: true` | Invoice created and customer payment details are available |
| `200` | `duplicate: true` | Existing invoice returned for the same idempotent request |
| `400` | `invalid_amount_toman`, `valid_idempotency_key_required`, `invalid_external_id`, `invoice_amount_out_of_range` | Request validation failed |
| `409` | `verified_wallet_required` | No verified destination wallet exists |
| `409` | `external_id_already_used` | External order ID is already associated with another invoice |
| `409` | `idempotency_key_reused_with_different_request` | The key was reused with a different amount or external ID |
| `409` | `invoice_creation_outcome_unknown_manual_review` | A previous request has an unknown provider outcome; manual review is required |
| `502` | `payment_card_details_unavailable` | Provider invoice exists but usable payment-card details are unavailable; invoice is under review |
| `502` | `payment_create_outcome_unknown_manual_review` | Provider creation outcome is uncertain; do not issue a second invoice |
| `503` | `blupal_invoice_creation_not_ready` | Live collection prerequisites are not all satisfied |
| `503` | Bitpin market error | A valid current public market quote could not be obtained |

### `GET /api/v1/merchant/invoices`

**Required scope:** `invoices:read`

Returns the most recent 100 merchant invoices, plus readiness fields:

- `payout_wallet_ready`
- `can_create_invoices`
- `payment_available`
- `settlement_mode` (currently `manual`)

Each invoice includes its ID, external ID, Toman amount, GRAM base-unit amounts, status, quote expiry, checkout URL, payment instructions when available, destination wallet snapshot and manual payout details when recorded.

### `GET /api/v1/merchant/invoices/{id}`

**Required scope:** `invoices:read`

Returns one invoice belonging to the authenticated merchant:

```json
{
  "ok": true,
  "invoice": {
    "id": "INVOICE_UUID",
    "external_id": "order-2026-000001",
    "amount_toman": 250000,
    "asset_symbol": "GRAM",
    "network_code": "TON",
    "gram_amount_nano": 1234567890,
    "status": "waiting_for_bank",
    "checkout_url": "https://gram-pay-api.hazhanhasani4268.workers.dev/pay/...",
    "can_refresh": true
  }
}
```

The endpoint is merchant-scoped. An invoice belonging to another merchant is not disclosed; the response is `404 invoice_not_found`.

### `POST /api/v1/merchant/invoices/{id}/refresh`

**Required scope:** `invoices:read`

Performs a fresh server-to-server BluPal invoice status lookup and reconciles the local invoice. This is a recovery path if a callback is delayed or missed.

Successful response:

```json
{
  "ok": true,
  "result": {
    "status": "bank_confirmed",
    "paid": true,
    "verified": true,
    "quote_valid": true
  },
  "invoice": {
    "id": "INVOICE_UUID",
    "status": "bank_confirmed"
  }
}
```

The `result` fields depend on the provider status and reconciliation outcome. If the provider invoice ID is not available, the endpoint returns `409 provider_invoice_not_available`. Provider lookup failures return `502`.

## 9. Merchant GRAM balance

### `GET /api/v1/merchant/balance`

**Required scope:** `invoices:read`

Returns the merchant's posted, ledger-backed GRAM balance and a fee breakdown.

Response shape:

```json
{
  "ok": true,
  "balance": {
    "gross_gram_nano": "0",
    "service_fee_gram_nano": "0",
    "spread_fee_gram_nano": "0",
    "platform_fee_gram_nano": "0",
    "merchant_credit_gram_nano": "0",
    "exchange_fee_gram_nano": "0",
    "withdrawal_fee_gram_nano": "0",
    "network_fee_gram_nano": "0",
    "fiat_payment_fee_gram_nano": "0",
    "network_fee_ton_nano": "0",
    "other_fee_gram_nano": "0",
    "total_operational_fee_gram_nano": "0",
    "settled_gram_nano": "0",
    "net_balance_gram_nano": "0",
    "pending_settlement_count": 0,
    "pending_settlement_gram_nano": "0"
  },
  "fee_config": {
    "service_fee_ppm": 0,
    "spread_ppm": 0
  },
  "settlement_mode": "manual"
}
```

All `*_gram_nano` and `*_ton_nano` balance values are integer strings in the smallest unit. Convert them for display by dividing by 1,000,000,000; retain the original string for storage and calculations.

Definitions:

- `gross_gram_nano`: reference gross GRAM before GRAM PAY service fee/spread.
- `service_fee_gram_nano`, `spread_fee_gram_nano`: GRAM equivalents of the platform service fee and price spread.
- `merchant_credit_gram_nano`: merchant GRAM entitlement credited for provider-verified invoices whose quote remained valid.
- `exchange_fee_gram_nano`, `withdrawal_fee_gram_nano`, `network_fee_gram_nano`, `fiat_payment_fee_gram_nano`, `other_fee_gram_nano`: actual operational fees recorded during manual payout, expressed as GRAM equivalents.
- `network_fee_ton_nano`: separately recorded network fee in TON; this is an audit value and is not added to the GRAM fee total.
- `settled_gram_nano`: net GRAM amount recorded as manually sent to merchants.
- `net_balance_gram_nano`: current posted merchant ledger balance.
- `pending_settlement_count`, `pending_settlement_gram_nano`: provider-verified invoices awaiting manual GRAM transfer and not yet recorded as paid out.

This is an internal ledger balance, not an on-chain wallet balance. GRAM PAY does not automatically monitor deposits or sign withdrawals.

## 10. API key management endpoints

These endpoints require an interactive merchant-owner/admin session cookie (`gp_session`). They do not accept merchant API keys.

### `GET /api/v1/merchant/api-keys`

Returns up to 50 key records for the current merchant. Secret values are never returned.

### `POST /api/v1/merchant/api-keys`

Request:

```json
{
  "label": "Main shop backend",
  "scopes": ["invoices:read", "invoices:create"],
  "expires_in_days": 90
}
```

- `label`: required, 2–60 characters.
- `scopes`: optional; if omitted, defaults to `invoices:read` and `invoices:create`. If supplied, it must contain at least one supported scope.
- `expires_in_days`: optional; integer from 1 to 365, default 90.
- Maximum 10 active keys per merchant.

HTTP `201` response:

```json
{
  "ok": true,
  "api_key": {
    "id": "API_KEY_UUID",
    "label": "Main shop backend",
    "key_prefix": "gp_live_...",
    "scopes": ["invoices:read", "invoices:create"],
    "expires_at": "2027-03-11T00:00:00.000Z",
    "created_at": "2026-12-11T00:00:00.000Z"
  },
  "secret": "gp_live_FULL_SECRET_SHOWN_ONCE"
}
```

Save `secret` immediately in a secrets manager. It cannot be retrieved again.

### `POST /api/v1/merchant/api-keys/{id}/revoke`

Immediately revokes the key. Response:

```json
{ "ok": true, "revoked_at": "2026-12-11T00:00:00.000Z" }
```

## 11. Outgoing merchant webhooks

Webhook endpoint management requires an interactive merchant-owner/admin session cookie. A merchant API key cannot create or manage webhook endpoints.

### Create an endpoint — `POST /api/v1/merchant/webhooks`

Request:

```json
{
  "label": "Shop backend",
  "url": "https://merchant.example.com/webhooks/gram-pay",
  "events": [
    "invoice.created",
    "invoice.payment_confirmed",
    "invoice.payment_review",
    "invoice.expired",
    "invoice.gram_sent"
  ]
}
```

Validation and limits:

- Label is required and must be 2–80 characters.
- URL must be HTTPS, use a public hostname and use port 443 (or omit the port).
- URL credentials, fragments, IP-literal hosts, localhost, `.local`, `.internal` and `.test` hosts are rejected.
- Redirects are not followed.
- Select at least one supported event.
- Maximum 10 active webhook endpoints per merchant.
- The signing secret is displayed only at creation or rotation and is encrypted at rest.

Supported event types:

| Event | When it is queued | `data` object |
|---|---|---|
| `invoice.created` | A local invoice has been created and linked to the provider result | `invoice_id`, `external_id`, `amount_toman`, `gram_amount_nano`, `status` |
| `invoice.payment_confirmed` | BluPal payment is verified and the quote is still valid | `invoice_id`, `external_id`, `amount_toman`, `gram_amount_nano`, `status`, `paid_at` |
| `invoice.payment_review` | BluPal payment is verified but the locked GRAM quote has expired | Same fields as `invoice.payment_confirmed` |
| `invoice.expired` | BluPal confirms invoice expiry | `invoice_id`, `external_id`, `amount_toman`, `status` |
| `invoice.gram_sent` | An administrator records the manual TON transfer | `invoice_id`, `gram_amount_nano`, `gross_gram_amount_nano`, fee fields, `wallet_address`, `memo`, `tx_hash`, `confirmed_at`, `transfer_mode` |

Every delivery uses this envelope:

```json
{
  "id": "EVENT_UUID",
  "type": "invoice.payment_confirmed",
  "created_at": "2026-12-11T07:00:00.000Z",
  "data": {
    "invoice_id": "INVOICE_UUID",
    "external_id": "order-2026-000001",
    "amount_toman": 250000,
    "gram_amount_nano": 1234567890,
    "status": "bank_confirmed",
    "paid_at": "2026-12-11T07:00:00.000Z"
  }
}
```

The same event ID may be delivered more than once. Consumers must deduplicate using the event ID and must not assume exactly-once delivery.

### Signature headers

The Worker sends the raw JSON body with:

| Header | Description |
|---|---|
| `Content-Type` | `application/json` |
| `X-GRAM-PAY-Event` | Event type |
| `X-GRAM-PAY-Delivery` | Event ID (same value as body `id`) |
| `X-GRAM-PAY-Timestamp` | Unix timestamp in seconds |
| `X-GRAM-PAY-Signature` | `sha256=<hex>` HMAC-SHA256 signature |

Signature input:

```text
HMAC_SHA256(webhook_secret, timestamp + "." + raw_request_body)
```

Verify the exact raw request bytes before parsing the JSON. Do not parse and re-serialize the body before calculating the HMAC.

Node.js verification example:

```javascript
import crypto from "node:crypto";

export function verifyGramPayWebhook(rawBody, headers, secret) {
  const timestamp = headers["x-gram-pay-timestamp"];
  const supplied = headers["x-gram-pay-signature"] || "";
  const deliveryId = headers["x-gram-pay-delivery"];

  if (!/^\\d+$/.test(String(timestamp || ""))) return false;

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (ageSeconds > 300) return false;

  const digest = crypto
    .createHmac("sha256", secret)
    .update(String(timestamp) + "." + rawBody, "utf8")
    .digest("hex");

  const expected = "sha256=" + digest;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(supplied, "utf8");

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  return Boolean(deliveryId);
}
```

Use a timestamp tolerance appropriate to your system clock; the example uses five minutes. Keep your webhook secret private and rotate it immediately if it may have been exposed.

### Delivery, retries and management

- The scheduled Worker runs every minute.
- Each delivery is attempted at most eight times.
- Failed deliveries use exponential backoff starting at 30 seconds, doubling per attempt and capped at one hour.
- Only a successful 2xx response is recorded as delivered.
- Redirects are not followed.
- Delivery history returns the latest 50 records for an endpoint.

Management endpoints:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/merchant/webhooks` | List endpoints and delivery counts |
| `POST` | `/api/v1/merchant/webhooks` | Create endpoint |
| `POST` | `/api/v1/merchant/webhooks/{id}/rotate` | Rotate secret; old secret stops working |
| `POST` | `/api/v1/merchant/webhooks/{id}/disable` | Disable endpoint |
| `GET` | `/api/v1/merchant/webhooks/{id}/deliveries` | Read delivery history |

## 12. Invoice lifecycle and payment verification

The expected high-level flow is:

1. Merchant creates an invoice.
2. GRAM PAY snapshots the market quote and verified destination wallet.
3. BluPal creates the fiat invoice; GRAM PAY displays its payment details on the branded checkout page.
4. BluPal callback is received as a notification.
5. The Worker fetches the BluPal invoice server-to-server and checks Live mode, `PAID` status, original/final amount and provider transaction ID.
6. If the quote remains valid, the invoice becomes `bank_confirmed` and the ledger credit is posted.
7. If payment is confirmed after the quote expires or a verification mismatch occurs, the invoice is moved to `under_review`.
8. The operator manually sends GRAM to the snapshotted TON address and records the transaction hash.
9. The invoice becomes `completed` and the `invoice.gram_sent` event is queued.

Common internal invoice states:

| State | Meaning |
|---|---|
| `created` | Local invoice record created; provider creation is in progress |
| `waiting_for_bank` | Provider invoice is ready and waiting for customer payment |
| `bank_confirmed` | Fiat payment verified; GRAM transfer is still manual/pending |
| `under_review` | Provider outcome, payment details, quote expiry or reconciliation requires review |
| `expired` | Provider invoice expired |
| `cancelled` | Provider invoice was cancelled |
| `failed` | Provider invoice creation failed with a known failure |
| `completed` | Administrator recorded the manual GRAM transfer |

The system also recognizes intermediate/legacy ledger workflow states `asset_acquired`, `credited`, `batched` and `payout_pending` in balance aggregation. Integrators should treat unknown future status values as non-terminal unless their business rules explicitly handle them.

### Quote expiry

The GRAM quote is locked for ten minutes from invoice creation. A provider-confirmed payment after that quote expiry is not automatically credited at the stale quote; it is moved to review. A callback arriving late does not bypass this rule.

### Manual payout and fee accounting

The admin-only endpoint is:

`POST /api/v1/admin/invoices/{id}/manual-payout`

It records an already-performed transfer; it does not initiate a transfer. It requires a `bank_confirmed` invoice, a snapshotted wallet, a unique TON transaction hash and enough posted merchant ledger balance. The operator may record GRAM-equivalent exchange, withdrawal, network, fiat-collection and other fees. If `network_fee_ton` is non-zero, `network_fee_gram` must also contain the GRAM equivalent to deduct.

Request body:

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

All fee amounts are decimal GRAM/TON strings with up to 9 fractional digits. GRAM-equivalent fee fields are deducted from the merchant's available GRAM. `network_fee_ton` is an additional audit value; when it is non-zero, `network_fee_gram` is also required. The endpoint returns the recorded payout, fee breakdown and `invoice_status: "completed"`. It rejects an already completed invoice, a reused transaction hash, an invoice that is not `bank_confirmed`, or fees that exceed the merchant balance.

GRAM PAY service fee and spread are already reflected in the invoice quote and must not be deducted a second time during payout.

## 13. Error handling

Errors use JSON with `ok: false` and an `error` code. Some responses include additional fields such as `required_scope`, `min_toman`, `max_toman`, `status`, `missing` or an invoice object.

| HTTP status | Meaning | Typical error codes |
|---:|---|---|
| `400` | Invalid JSON or request data | `invalid_json`, `invalid_amount_toman`, `valid_idempotency_key_required`, `invalid_external_id`, `invalid_ton_wallet_address`, `invalid_webhook_events` |
| `401` | Missing, invalid or expired authentication | `unauthorized`, `invalid_or_expired_api_key`, `telegram_auth_failed` |
| `403` | Authenticated identity lacks the required role/scope or origin | `forbidden`, `merchant_access_required`, `api_key_scope_forbidden`, `interactive_session_required`, `origin_not_allowed` |
| `404` | Resource not found within the current merchant/account | `invoice_not_found`, `webhook_not_found`, `api_key_not_found_or_revoked` |
| `409` | State conflict, duplicate or unmet prerequisite | `external_id_already_used`, `idempotency_key_reused_with_different_request`, `verified_wallet_required`, `provider_invoice_not_available` |
| `502` | Upstream provider lookup/create failure or uncertain result | `payment_status_unavailable`, `payment_create_outcome_unknown_manual_review` |
| `503` | Service or integration is not ready/available | `blupal_invoice_creation_not_ready`, `bitpin_market_unavailable`, `internal provider unavailable` |

Recommended client behavior:

- For `400`, correct the request before retrying.
- For `401`, verify the API key, expiry and revocation status; do not retry indefinitely.
- For `403`, create a key with the required scope or use the correct interactive owner/admin session.
- For `409`, read the current invoice/resource state before attempting another action.
- For `502` with an unknown invoice-create outcome, reuse the original idempotency key and request manual review; do not create a replacement invoice.
- For `503`, retry with bounded backoff only after checking service readiness.

Example error:

```json
{
  "ok": false,
  "error": "api_key_scope_forbidden",
  "required_scope": "invoices:create"
}
```

## 14. Admin and internal operations API

These endpoints are for the GRAM PAY operator/admin Mini App, not merchant integrations. They require a valid interactive `gp_session` cookie whose user role is `admin`. Merchant API keys are not accepted.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/admin/overview` | Operational counts and mode flags |
| `GET` | `/api/v1/admin/settings` | Non-secret system settings |
| `GET` | `/api/v1/admin/integrations` | Integration readiness |
| `GET` | `/api/v1/admin/integrations/config` | Non-secret config and secret-presence flags |
| `PUT` | `/api/v1/admin/integrations/config` | Save provider settings and encrypted secrets |
| `POST` | `/api/v1/admin/integrations/test` | Read-only connectivity tests |
| `GET` / `POST` | `/api/v1/admin/telegram/webhook` | Read status / configure bot webhook and menu |
| `GET` | `/api/v1/admin/wallets` | List merchant wallets for review |
| `POST` | `/api/v1/admin/wallets/{id}/verify` | Verify a wallet |
| `POST` | `/api/v1/admin/wallets/{id}/disable` | Disable a wallet |
| `GET` | `/api/v1/admin/merchants` | Merchant directory |
| `GET` | `/api/v1/admin/merchant-applications` | Merchant application directory |
| `POST` | `/api/v1/admin/merchant-applications/{id}/approve` | Approve an application |
| `POST` | `/api/v1/admin/merchant-applications/{id}/reject` | Reject an application |
| `GET` | `/api/v1/admin/invoices` | Invoice directory |
| `POST` | `/api/v1/admin/invoices/{id}/manual-payout` | Record a manual TON transfer and actual fees |
| `GET` | `/api/v1/admin/bank-transactions` | Verified provider transaction records |
| `GET` | `/api/v1/admin/settlements` | Settlement records |
| `GET` | `/api/v1/admin/audit-logs` | Audit trail |

The BluPal connection test is read-only. It checks an existing invoice when an ID is available; it does not create a test invoice. The Bitpin test reads the public market only. TON RPC testing reads the mainnet masterchain and does not sign or broadcast transactions.

## 15. Provider callbacks

### BluPal callback — `POST /api/v1/webhooks/blupal`

`GET /api/v1/webhooks/blupal` is a read-only callback health check and reports the accepted method and server-side verification mode.

This route is for BluPal, not for merchant systems. The callback body is treated as an untrusted notification. GRAM PAY validates the event shape and then fetches the invoice directly from BluPal using the server-side API key. The provider response must match Live mode, `PAID` status, original/final amounts and transaction ID before the payment can be confirmed.

BluPal's published guide does not document a callback signature header. Therefore the callback body itself is not treated as proof of payment.

### Telegram callback — `POST /api/v1/webhooks/telegram`

This route receives Telegram bot updates and is protected by the configured Telegram webhook secret. It is not a merchant webhook endpoint.

## 16. Operational and security boundaries

- Never expose an API key or webhook secret in a browser or mobile client.
- Use HTTPS for every integration endpoint.
- Keep API keys scoped and rotate/revoke compromised credentials.
- Verify webhook signatures against the raw body and deduplicate by event ID.
- Keep server clocks synchronized for webhook timestamp checks.
- Use idempotency keys for invoice creation and do not change them on retry.
- Do not assume a callback proves payment; rely on the server-side BluPal status verification.
- Do not assume `bank_confirmed` means GRAM was sent.
- Do not calculate merchant balance from the invoice list; use the ledger-backed balance endpoint.
- Do not describe the internal ledger balance as an on-chain wallet balance.
- Do not expect Bitpin order placement, private account access, deposits or withdrawals.
- Do not expect automatic TON deposits, transaction signing, withdrawals or automated merchant payouts in this release.

For provider-specific setup, see [BluPal integration](./BLUPAL_INTEGRATION.md), [architecture](./ARCHITECTURE.md) and [security/operations](./SECURITY.md).
