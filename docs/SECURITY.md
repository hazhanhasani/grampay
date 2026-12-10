# Security and Operations

## Production-pending safety
This is not yet a live payment gateway. Do not use it to receive customer funds.
- Operating mode is `production_setup_pending`; financial operations fail closed.
- No simulated invoice, bank payment, exchange order or payout is fabricated.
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

## Financial data rules
- Store Toman amounts as integer Toman.
- Store GRAM amounts as integer nano-units.
- Store prices as integer micro-Toman per GRAM.
- Keep quote snapshots immutable after invoice issuance.
- Use idempotency keys for bank events, ledger journals, exchange orders, and withdrawals.
- Ledger journal balancing must be validated in application logic before committing a D1 batch.
- Never infer bank payment confirmation from a screenshot or user assertion.

## Required before live use
1. Select and contract a bank/provider API that can read the shared account statement or identified deposits and return unique transaction references.
2. Configure Bitpin API credentials with a restricted IP allow-list; confirm GRAM/IRT market access, order permissions, withdrawal restrictions and OTP requirements.
3. Implement and secure the TON treasury signing/payout adapter, including hot-wallet limits, cold reserve, replay protection and on-chain confirmation.
4. Complete legal/compliance review for collection, custody, conversion and transfer flows.
5. Independently review the double-entry ledger, idempotency, reconciliation, key management and recovery procedures.
6. Complete provider-backed end-to-end tests and a controlled production pilot. Bitpin has no sandbox, so no live order or withdrawal is to be used as a test.
