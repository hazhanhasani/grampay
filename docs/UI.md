# GRAM PAY Mini App UI

## Design system
- Custom GRAM PAY interface; no purchased dashboard template.
- Deep graphite/green dark theme and soft neutral light theme.
- Responsive layout: desktop side navigation and mobile bottom navigation.
- Persian (RTL) and English (LTR).
- Theme and language preferences are stored locally on the current device.
- Telegram Web App SDK is used when the page is opened inside Telegram.

## Merchant workspace
- Overview and balance summary.
- Invoice and payment history.
- Hourly settlement center.
- TON / GRAM destination wallet.
- API keys and webhook integration information.
- Preferences and account status.

## Central admin workspace
- Platform overview.
- Merchant directory.
- Payment and bank transaction review.
- Bank reconciliation queue.
- Settlement batches.
- Risk review.
- Audit trail.
- Platform settings.

## Data behavior
- The UI does not fabricate financial activity. Empty states are shown until real records exist.
- Admin list pages load from authenticated, read-only Worker endpoints.
- Unauthenticated browser access is a design preview only.
- Financial actions remain disabled while the platform is in simulation mode.
- Telegram authentication is verified server-side; the client does not assign roles.
