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
4. The provider returns `amount`, `final_amount`, `invoice_id`, `payment_link`, `card_number` and `mode`. GRAM PAY ignores and discards `payment_link`; the card number and exact amount are used to render the GRAM PAY checkout page.
5. GRAM PAY stores the original amount and exact final Rial amount separately. The customer is never redirected to the provider-hosted page and does not see provider branding. The random 0–999 Rial suffix is an exact payment-matching amount; it is not added to the merchant's GRAM entitlement.
6. The GRAM price quote is internally locked for ten minutes. The published live invoice response has no expiry. If a payment is confirmed after the quote expiry, it is recorded as `under_review`, not automatically converted.

The provider currently documents invoice limits of 100,000–500,000,000 Rial. GRAM PAY applies the lower of the merchant's own limits and the provider's maximum.

## Customer checkout and callback
The only customer-facing URL is the GRAM PAY-owned link `https://gram-pay-api.hazhanhasani4268.workers.dev/pay/{public_token}`. The public token is a random 128-bit value stored on the invoice. The checkout page displays the merchant/order context, destination card number and exact Rial amount, with copy controls and a status refresh. It does not contain provider branding or a provider payment URL.

Register this callback/webhook URL in the provider API Key settings:

`https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/webhooks/blupal`

This endpoint is a server-to-server payment notification receiver, not a customer redirect/return URL. The customer stays on the GRAM PAY page and can refresh the payment status there.

## Read-only connection check
The admin connection test never creates an invoice. It uses the latest local BluPal invoice when available; otherwise, an administrator must enter the ID of an existing Live invoice in `BLUPAL_TEST_INVOICE_ID`. The Worker performs only `GET /v1/invoices/{invoice_id}` and checks the returned `mode=live`. If no invoice ID is available, the Worker probes ID `0`; a `not_found` response proves only that the endpoint responded and does not fully verify a real invoice or Live mode. No customer checkout is opened.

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
The published create endpoint does not document a provider-side idempotency key. GRAM PAY requires a merchant-scoped idempotency key and creates its local invoice record before contacting BluPal. If the network times out or a server error leaves the provider outcome unknown, the local invoice is put into `under_review`; the same request is not blindly repeated because it might create a second provider invoice. If BluPal returns a valid invoice ID but a malformed create response, GRAM PAY retains that provider ID, keeps the invoice under review, hides payment card details, and re-queries the provider status. It can return the invoice to `waiting_for_bank` only after a fresh Live status response confirms the exact requested amount, a valid 0–999 Rial suffix, and a still-valid GRAM quote.

## Current launch gate

The BluPal Live invoice adapter, server-side payment verification and GRAM PAY checkout are implemented. Live invoice creation is enabled only when the BluPal Live API key has passed a read-only lookup against an existing Live invoice, `BLUPAL_LIVE_PAYMENTS_ENABLED=true`, a valid public Bitpin market configuration and a verified merchant destination wallet are present. Changing the API key or reference invoice ID clears that verification and locks new invoice creation until the read-only check succeeds again. Bitpin private trading credentials and an automated TON payout adapter are not required.

Bitpin is a public market-data source only. The Worker reads the public GRAM/IRT quote and never authenticates to Bitpin or accesses private account endpoints.

This release uses manual GRAM settlement:
1. BluPal confirms the exact fiat payment through a fresh server-side invoice lookup.
2. The invoice moves to `bank_confirmed` only while its locked GRAM quote is valid. Late or mismatched payments go to `under_review`.
3. An operator sends the snapshotted GRAM amount from an external TON wallet to the snapshotted merchant destination and optional Memo/Comment.
4. An administrator records the TON transaction hash in the admin panel. Only then is the invoice marked `completed`.

Before public launch, complete a read-only test against an existing Live BluPal invoice, register the callback URL, confirm the Bitpin public quote, and perform one controlled low-value real payment followed by a manual GRAM transfer. Do not use a sandbox key or a fabricated payment to verify Live collection. Automated Jetton deposit monitoring, automated withdrawals and blockchain-side transaction verification remain out of scope; the manual admin record is an operator attestation, not an automatic chain proof.
