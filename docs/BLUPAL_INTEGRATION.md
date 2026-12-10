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
The admin connection test never creates an invoice. It uses the latest local BluPal invoice when available; otherwise, an administrator can save the ID of an existing live invoice in the `BLUPAL_TEST_INVOICE_ID` field on the Integrations settings page. The Worker performs only `GET /v1/invoices/{invoice_id}` and verifies the returned mode is `live`. The reference ID is used only for the read-only API check; no customer checkout is opened.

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

The BluPal Live invoice adapter and GRAM PAY checkout are implemented. Invoice creation is independently available when both the BluPal Live API key and the explicit `BLUPAL_LIVE_PAYMENTS_ENABLED` switch are configured. This gate does not require Bitpin private trading, private Bitpin credentials, or the TON payout adapter.

Bitpin is a public market-data source only. The Worker reads the public GRAM/IRT quote and never authenticates to Bitpin or accesses its private account endpoints.

Enabling invoice creation allows BluPal fiat collection only. It does not mark the merchant's GRAM balance as credited and does not send an on-chain transfer. Before accepting customer funds in production, GRAM PAY must also complete and independently verify:
- TON GRAM Jetton deposit monitoring and payment attribution.
- The treasury custody/signing model and secure automated GRAM withdrawals.
- Ledger crediting, idempotency, confirmation handling and reconciliation.
- Withdrawal limits, risk controls, emergency pause and a controlled mainnet pilot.

Keep `BLUPAL_LIVE_PAYMENTS_ENABLED=false` until the end-to-end fiat-to-GRAM fulfilment path is ready for production.
