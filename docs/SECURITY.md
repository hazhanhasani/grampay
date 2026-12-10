# Security and Operations

## Production boundaries

- Bitpin is used only to retrieve the public GRAM/IRT market quote. No private Bitpin API key or secret is required, stored, authenticated, or used. Legacy Bitpin private credentials are removed from the encrypted integration settings at runtime.
- BluPal Live invoice creation is gated by the server-side Live API key, the explicit `BLUPAL_LIVE_PAYMENTS_ENABLED` switch, a valid public Bitpin market configuration, and a verified merchant destination wallet. It does not depend on a separate bank-statement adapter, Bitpin private trading, a TON treasury private key, or automated TON signing.
- BluPal's hosted payment URL is discarded. Customers remain on the GRAM PAY-branded checkout page and see only GRAM PAY payment instructions.
- Provider callbacks are untrusted notifications. The Worker re-queries the provider invoice and checks Live mode, PAID status, original/final amount and transaction ID before recording a verified fiat payment.
- A verified fiat payment is not the same as a completed GRAM transfer. On-chain credit/payout status must be tracked separately.
- TON deposits and withdrawals are handled manually outside GRAM PAY. The operator sends GRAM from an external wallet and records the transaction hash in the admin panel; the Worker never signs or broadcasts the transfer. TON RPC testing is optional and is not a prerequisite for this manual workflow.
- No simulated invoice, payment, exchange order, deposit or payout is fabricated.
- A timeout during invoice creation is treated as an unknown outcome; the local invoice is placed under review and is not blindly re-created because BluPal's create endpoint does not document an idempotency key.
- Merchant clients should send `Idempotency-Key` (or `idempotency_key` in the body); GRAM PAY stores the key per merchant and returns the original local invoice on retries. This does not imply that BluPal supports provider-side idempotency, so an unknown provider outcome remains under manual review.
- Pending BluPal invoices are re-queried by the one-minute scheduled Worker as a recovery path if a provider webhook is delayed or missed.
- Telegram login requires `TELEGRAM_BOT_TOKEN`; webhook registration also requires `TELEGRAM_WEBHOOK_SECRET`.
- Admin privileges are granted only to numeric IDs in server-side `ADMIN_TELEGRAM_IDS`.

## Merchant access control

- Telegram login creates an authenticated user session, not merchant privileges.
- Non-admin users must submit a merchant application before the merchant workspace is shown.
- Application status is checked server-side; pending and rejected applicants cannot unlock the workspace by changing client-side state.
- Only an authenticated administrator can approve or reject an application.
- Approval creates an active merchant and owner membership.
- Rejected applicants may resubmit; pending or approved applications cannot be duplicated.
- Application review decisions are written to the audit log. Applicant notifications are best-effort Telegram messages.

## Merchant API keys

- Keys are scoped to one active merchant and are accepted only while the creator's user account and merchant membership remain active.
- Raw keys are returned only once. The database stores a SHA-256 hash and a short display prefix.
- Supported scopes are `invoices:read`, `invoices:create`, `wallets:read`, and `wallets:write`.
- Keys expire in 1–365 days and may be revoked immediately by a merchant owner/admin.
- Key management endpoints require an interactive Telegram session; API keys cannot create, list, revoke, or rotate other API keys.

## Outgoing webhooks

- Endpoint URLs must use HTTPS. IP-literal, localhost, local/internal/test hostnames and nonstandard ports are rejected.
- Redirects are not followed.
- Webhook secrets are encrypted at rest and shown only at creation or rotation.
- Payloads are signed with HMAC-SHA256 over `timestamp + "." + raw_body`.
- Delivery is idempotently recorded per endpoint/event. Retries use exponential backoff and stop after eight attempts.
- Response bodies and merchant secrets are never copied into delivery logs.

## Merchant destination wallet rules

- Only an active merchant owner/admin membership may add or edit a payout destination.
- Accept only mainnet TON friendly addresses with valid CRC16 checksum or raw workchain-0 addresses; reject testnet and unsupported workchains.
- Optional Memo/Comment is bounded and rejects control characters. It is stored separately from the address.
- New/reactivated wallets start pending and require administrator review before use.
- Each invoice snapshots the currently verified destination address and optional Memo/Comment.
- After BluPal confirms the fiat payment, the operator sends GRAM manually and records the TON transaction hash. Only an admin session can mark the invoice completed.
- A registered address is not proof of ownership and does not itself trigger a transfer.

## Financial data rules

- Store Toman amounts as integer Toman.
- Store GRAM amounts as integer nano-units.
- Store prices as integer micro-Toman per GRAM.
- Keep quote snapshots immutable after invoice issuance.
- Use idempotency keys for invoices, provider events, ledger journals, webhook deliveries and withdrawals.
- Ledger journal balancing must be validated in application logic before committing a D1 batch.
- Never infer bank payment confirmation from a screenshot or user assertion.

## Required before automated TON deposits/withdrawals

1. Confirm the GRAM Jetton master contract address and token decimals on TON mainnet.
2. Choose a deposit attribution model (shared address with required unique memo, or per-user deposit addresses) and confirmation threshold.
3. Choose a treasury signer model (isolated signer or managed custody service); never place an unrestricted hot-wallet private key in browser code.
4. Define withdrawal limits, daily caps, velocity controls, allowlists, replay protection and emergency pause.
5. Implement idempotent on-chain event indexing and transaction confirmation/reorg handling.
6. Implement signed Jetton transfer construction and broadcast with strict balance checks and audit trails.
7. Test on testnet and then run a limited mainnet pilot before enabling automated flows.
