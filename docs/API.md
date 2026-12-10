# GRAM PAY API — Bootstrap Contract

All routes return JSON. The Worker is currently in simulation mode.

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/` | Public | Service identity |
| GET | `/health` | Public | D1 connectivity |
| GET | `/api/v1/public/config` | Public | App settings and feature flags |
| POST | `/api/v1/auth/telegram` | Telegram initData | Validate Telegram launch data and issue a session |
| GET | `/api/v1/me` | Bearer session | Current user |
| GET | `/api/v1/admin/overview` | Admin | Initial operational counts |
| GET | `/api/v1/admin/settings` | Admin | Non-secret system settings |
| POST | `/api/v1/webhooks/telegram` | Telegram webhook secret | Store update idempotently |

## Telegram authentication
Request body:
```json
{ "initData": "query_id=...&user=...&auth_date=...&hash=..." }
```
The Worker validates the HMAC signature and rejects initData older than five minutes.

Invoice creation, bank confirmation, live pricing, exchange order placement, and withdrawals are deliberately not exposed yet.
