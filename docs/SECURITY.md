# Security and Operations

## Production-pending safety
This is not yet a live payment gateway. Do not use it to receive customer funds.
- Operating mode is `production_setup_pending`; financial operations fail closed.
- No simulated invoice, bank payment, exchange order or payout is fabricated.
- The fiat provider API key is held only as a Worker secret; it is never sent to the browser. Provider-hosted checkout links are discarded. Customers see only the GRAM PAY checkout page, exact transfer amount and destination card.
- Provider callbacks are treated as untrusted notifications. A callback never changes payment state by itself: the Worker queries the provider invoice endpoint and checks live mode, PAID status, exact original/final Rial amounts and transaction ID.
- A timeout during invoice creation is treated as an unknown outcome; the local invoice is placed under review and is not blindly re-created because the published BluPal create endpoint does not document an idempotency key.
- The Bitpin adapter is read-only and only retrieves public market data; it does not place orders or withdraw assets.
- Bank verification, private exchange orders and TON payouts remain disabled until their adapters are implemented, configured and independently verified.
- Telegram login is unavailable until `TELEGRAM_BOT_TOKEN` is configured as a Worker secret.
- Admin privileges are granted only to IDs in server-side `ADMIN_TELEGRAM_IDS`.

## Merchant access control
- A Telegram login creates an authenticated user session, not merchant privileges.
- All non-admin users must submit a merchant application before the merchant workspace is shown.
- Application status is checked server-side; pending and rejected applicants cannot unlock the workspace by changing client-side state.
- Only an authenticated administrator can approve or reject an application.
- Approval creates an active merchant and owner membership and changes the user's role to `merchant`.
- Rejected applicants may resubmit; pending or approved applications cannot be duplicated.
- Application review decisions are written to the audit log. Applicant notifications are best-effort Telegram messages.

## Merchant destination wallet rules
- Only an active merchant owner/admin membership may add or edit a payout destination.
- Accept only mainnet TON friendly addresses with valid CRC16 checksum or raw workchain-0 addresses; reject testnet and unsupported workchains.
- Optional Memo/Comment is bounded and rejects control characters. It is stored separately from the address.
- New/reactivated wallets start pending and require an authenticated administrator review before payout use. A registered address is not proof of ownership.
- The current TON payout adapter is disabled; a verified wallet cannot yet trigger a transfer.

## Financial data rules
- Store Toman amounts as integer Toman.
- Store GRAM amounts as integer nano-units.
- Store prices as integer micro-Toman per GRAM.
- Keep quote snapshots immutable after invoice issuance.
- Use idempotency keys for bank events, ledger journals, exchange orders, and withdrawals.
- Ledger journal balancing must be validated in application logic before committing a D1 batch.
- Never infer bank payment confirmation from a screenshot or user assertion.

## Required before live use
1. Create the live payment-provider API key and store it only as a Worker secret; register the GRAM PAY webhook URL in the provider's API Key settings: `https://gram-pay-api.hazhanhasani4268.workers.dev/api/v1/webhooks/blupal`.
2. Confirm the payment-provider merchant account, settlement account, fee schedule, support process and payment dispute/reversal procedures.
3. Configure Bitpin API credentials with a restricted IP allow-list; confirm GRAM/IRT market access, order permissions, withdrawal restrictions and OTP requirements.
4. Implement and secure the TON treasury signing/payout adapter, including hot-wallet limits, cold reserve, replay protection and on-chain confirmation.
5. Complete legal/compliance review for collection, custody, conversion and transfer flows.
6. Independently review the double-entry ledger, idempotency, reconciliation, key management and recovery procedures.
7. Complete provider-backed end-to-end tests and a controlled production pilot. Do not enable the live collection switch before the conversion and payout chain is ready.
