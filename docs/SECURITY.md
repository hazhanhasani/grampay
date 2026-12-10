# Security and Operations

## Bootstrap safety
This is a foundation deployment, not a live payment gateway. Do not use it to receive customer funds.
- Trading mode is fixed to `simulation`.
- Bank verification, live exchange orders, and withdrawals are disabled.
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
1. Contracted bank/provider API with authenticated transaction events and unique references.
2. Written confirmation from the exchange about commercial API access and automated withdrawal/OTP handling.
3. Legal/compliance review for collection, custody, conversion, and transfer flows.
4. Independent review of ledger, idempotency, reconciliation, and key management.
5. Staging simulations and a controlled production pilot.
