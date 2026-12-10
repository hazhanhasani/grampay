# BluPal — Primary Fiat Gateway Integration

## Provider contract
- Base URL: `https://blupal.top/api`
- Authentication: `X-API-Key: <BLUPAL_API_KEY>`
- Create invoice: `POST /v1/invoices/create`
- Invoice status: `GET /v1/invoices/{invoice_id}`
- Webhook event: `payment.completed`
- Live key prefix: `blu_live_`; sandbox key prefix: `blu_test_`

All provider requests are server-to-server from the Cloudflare Worker. The API key is never sent to the Mini App.

## Amount and quote handling
1. Merchant submits an integer amount in Toman.
2. GRAM PAY reads the live GRAM/IRT ask from Bitpin and calculates the service fee, spread and GRAM estimate using integer arithmetic.
3. GRAM PAY sends `amount = amount_toman * 10` to BluPal because the provider amount is in Rial.
4. BluPal returns `amount`, `final_amount`, `invoice_id`, `payment_link`, optional `card_number` and `mode`.
5. GRAM PAY stores the original amount and exact final Rial amount separately. The random 0–999 Rial suffix is an exact payment-matching amount; it is not added to the merchant's GRAM entitlement.
6. The GRAM price quote is internally locked for ten minutes. The published live invoice response has no expiry. If a payment is confirmed after the quote expiry, it is recorded as `under_review`, not automatically converted.

The provider currently documents invoice limits of 100,000–500,000,000 Rial. GRAM PAY applies the lower of the merchant's own limits and the provider's maximum.

## Webhook verification
BluPal's published guide does not document a webhook signature or secret header. Therefore:
- The webhook body is only a notification and is never trusted as payment proof.
- The Worker validates the event shape, looks up the local invoice by BluPal invoice ID, and calls the provider's invoice-status endpoint using the server-side API key.
- The status response must say `mode=live`, `status=PAID`, and its original amount, final amount and transaction ID must match the local invoice.
- Duplicate callbacks are idempotently logged by provider invoice, event type and payload hash.
- A status lookup failure returns HTTP 503 so BluPal can retry.
- The Worker does not store the complete callback payload or payer card data; it stores a payload hash for audit.

Webhook URL to configure in the BluPal API Key settings:

`https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/webhooks/blupal`

## Idempotency and uncertain create outcomes
The published create endpoint does not document a provider-side idempotency key. GRAM PAY requires a merchant-scoped idempotency key and creates its local invoice record before contacting BluPal. If the network times out or a server error leaves the provider outcome unknown, the local invoice is put into `under_review`; the same request is not blindly repeated because it might create a second provider invoice.

## Current launch gate
The adapter and merchant invoice UI are implemented, but real invoice issuance remains fail-closed until all of the following exist and are approved:
- BluPal live API key and explicit collection switch.
- Authenticated Bitpin private order adapter.
- TON treasury signing and payout adapter.
- Global live-operations switch and end-to-end production pilot.

Do not set `BLUPAL_LIVE_PAYMENTS_ENABLED=true` or `LIVE_OPERATIONS_ENABLED=true` while the exchange and TON payout adapters remain unimplemented.
