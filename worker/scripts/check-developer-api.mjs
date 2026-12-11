import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { APP_HTML } from "../src/ui.js";

const index = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const bitpin = await readFile(new URL("../src/bitpin.js", import.meta.url), "utf8");
const migration = await readFile(new URL("../../cloudflare/migrations/0005_api_keys_and_webhook_delivery.sql", import.meta.url), "utf8");
const payoutMigration = await readFile(new URL("../../cloudflare/migrations/0006_manual_gram_payouts.sql", import.meta.url), "utf8");
const ledgerMigration = await readFile(new URL("../../cloudflare/migrations/0007_merchant_net_gram_ledger.sql", import.meta.url), "utf8");
const ledgerMath = await readFile(new URL("../src/ledger-math.js", import.meta.url), "utf8");
const checkout = await readFile(new URL("../src/checkout.js", import.meta.url), "utf8");
const wrangler = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
const docs = await readFile(new URL("../../docs/API.md", import.meta.url), "utf8");
const openapi = await readFile(new URL("../../docs/openapi.yaml", import.meta.url), "utf8");

for (const route of [
  'path === "/api/v1/merchant/api-keys"',
  'path === "/api/v1/merchant/webhooks"',
  '"/api/v1/merchant/invoices"',
  `path === "/api/v1/merchant/balance"`,
  '"/api/v1/merchant/wallets"'
]) assert.ok(index.includes(route), "Missing merchant API route: " + route);

for (const scope of ["invoices:read", "invoices:create", "wallets:read", "wallets:write"]) {
  assert.ok(index.includes(scope), "Missing API scope: " + scope);
  assert.ok(docs.includes(scope), "Missing documented API scope: " + scope);
}
assert.ok(index.includes("gp_live_") && index.includes("invalid_or_expired_api_key"));
assert.ok(index.includes("created_by_user_id") && index.includes("expires_at"));
assert.ok(index.includes("interactive_session_required"), "API keys must not manage or rotate other keys.");
assert.ok(index.includes("merchant_owner_permission_required"), "API and webhook management must require owner/admin.");
assert.ok(index.includes("api_key_scope_forbidden"), "API key scopes must be enforced.");

for (const event of ["invoice.created", "invoice.payment_confirmed", "invoice.payment_review", "invoice.expired"]) {
  assert.ok(index.includes(event), "Missing webhook event: " + event);
  assert.ok(docs.includes(event), "Missing documented webhook event: " + event);
}
assert.ok(index.includes("X-GRAM-PAY-Signature"));
assert.ok(index.includes("HMAC") || index.includes("hmac("));
assert.ok(index.includes('timestamp + "." + body'));
assert.ok(index.includes("async function processWebhookDeliveries"));
assert.ok(index.includes('method === "GET" && path === "/api/v1"'), "The API root must expose a service descriptor instead of returning 404.");
assert.ok(index.includes('method === "GET" && path === "/api/v1/webhooks/blupal"'), "BluPal callback URL must support a read-only health check.");
assert.ok(index.includes("const blupalLiveApiVerified = Boolean("), "Live collection must require a successful read-only Live invoice verification.");
assert.ok(index.includes("blupalLiveApiVerified && bitpinApiBaseValid"), "Unverified BluPal credentials must not enable merchant invoices.");
assert.ok(index.includes('if (status === "connected") storedConfig.BLUPAL_LIVE_API_VERIFIED_AT = checkedAt'), "A successful Live invoice lookup must persist verification.");
assert.ok(index.includes('for(const field of ["BLUPAL_LIVE_API_VERIFIED_AT"'), "Changing the BluPal API key or verification invoice must invalidate verification and cached test status.");
assert.ok(!index.includes('"BLUPAL_TEST_INVOICE_ID","BLUPAL_LIVE_API_VERIFIED_AT"'), "Administrators must not be able to set the verification timestamp manually.");
assert.ok(index.includes('accepted_method: "POST"'));
assert.ok(index.includes("async function processPendingBluPalInvoices"));
assert.ok(index.includes("withRuntimeIntegrationConfig(env).then(runtimeEnv => processPendingBluPalInvoices(runtimeEnv))"));
assert.ok(index.includes("async scheduled(controller, env, ctx)"));
assert.ok(index.includes('request.headers.get("Idempotency-Key")'));
assert.ok(index.includes("idempotency_key_reused_with_different_request"), "Reusing an idempotency key with changed invoice parameters must be rejected.");
assert.ok(index.includes("error.providerInvoiceId"), "Malformed BluPal create responses must retain a valid provider invoice ID for read-only recovery.");
assert.ok(index.includes("providerFinalAmountValid") && index.includes("providerFinalAmount >= expectedAmount"), "Provider final amount must be a positive, exact provider-reported amount.");
assert.ok(index.includes("publicInvoiceDetails") && index.includes("GRAM_PAY_PUBLIC_INVOICE_RECOVERY_RETRY"), "The customer checkout must revalidate recoverable provider-created invoices.");
assert.ok(index.includes('"BLUPAL_CARD_HOLDER_NAME"'), "The recipient account holder name must be stored in encrypted integration settings.");
assert.ok(index.includes('card_holder_name: paymentAvailable ? (String(env.BLUPAL_CARD_HOLDER_NAME || "").trim() || null) : null'), "The public checkout must only expose the configured card holder name for payable invoices.");
assert.ok(APP_HTML.includes('id="cfgBlupalCardHolderName"') && APP_HTML.includes('BLUPAL_CARD_HOLDER_NAME:value("cfgBlupalCardHolderName")'), "Admins must be able to configure the bank card holder name from the Mini App.");
assert.ok(index.includes("blupal_last_checked_at<=?"), "Public checkout recovery must be rate-limited to prevent repeated provider polling.");
assert.ok(index.includes('providerStatus.status === "PENDING" && providerStatus.mode === "live" && exactAmounts'), "Pending status must still pass Live mode and exact amount validation.");
assert.ok(index.includes('const recoverableCreate = invoice.status === "under_review"'), "Recoverable provider-created invoices must be revalidated before returning to payment-ready.");
assert.ok(index.includes("const paidStates = ["), "Stale provider statuses must not downgrade an already paid or completed invoice.");
assert.ok(index.includes('previousError.startsWith("blupal_invalid_invoice_create_response")'), "Transient provider status mismatches must preserve recoverable create diagnostics.");
assert.ok(index.includes("responseCardNumber"), "A validated destination card can be recovered only after a fresh Live status check.");
assert.ok(index.includes('String(invoice.payment_provider_error || "").startsWith("blupal_invalid_invoice_create_response")'));
assert.ok(index.includes("status IN ('waiting_for_bank','under_review')"), "Scheduled reconciliation must retry provider-linked review invoices.");
assert.ok(index.includes("Number(existing.amount_toman) !== amountToman"), "Idempotency retries must match the original amount.");
assert.ok(index.includes("const raced = await env.DB.prepare"), "Concurrent duplicate invoice requests must return the original invoice.");
assert.ok(index.includes("const racedExternal = await env.DB.prepare"), "Concurrent duplicate order IDs must return a conflict.");
assert.ok(index.includes('providerStatus.status === "PAID"'), "Provider mismatch states must not be reported as paid.");
assert.ok(index.includes('result.status === "under_review" ? "review"'), "Webhook verification must preserve review outcomes.");
assert.ok(index.includes("async function merchantInvoiceDetails"));
assert.ok(index.includes("invoiceViewForRequest(row, request)"));
assert.ok(index.includes('mode: canCreateInvoices ? "live_collection_manual_settlement" : "production_setup_pending"'));
assert.ok(index.includes("manual_settlement_enabled: manualSettlementEnabled"));
assert.ok(index.includes("separate_bank_adapter_required: false"));
assert.ok(wrangler.includes('crons = ["* * * * *"]'), "Webhook delivery Cron Trigger is missing.");

for (const column of ["created_by_user_id", "expires_at", "secret_ciphertext", "delivered_at", "last_error"]) {
  assert.ok(migration.includes(column), "Migration is missing " + column);
}
assert.ok(migration.includes("idx_webhook_deliveries_due"));
assert.ok(index.includes('queueMerchantWebhookEvent(env, context.merchant.merchant_id, "invoice.created"'));
assert.ok(index.includes("queueMerchantWebhookEvent(env, invoice.merchant_id"));

assert.ok(index.includes("async function adminManualGramPayout"));
assert.ok(index.includes("manual-payout"));
assert.ok(index.includes("verified_wallet_required"), "Invoices must require a verified destination wallet.");
assert.ok(index.includes("payout_wallet_address") && index.includes("payout_wallet_memo"));
assert.ok(index.includes("INSERT INTO manual_payouts"));
assert.ok(index.includes("manual_gram_payout_confirmed"));
assert.ok(index.includes('"invoice.gram_sent"'));
assert.ok(index.includes("status='bank_confirmed'"), "Manual transfer must require a verified fiat payment.");
for (const column of ["payout_wallet_id", "payout_wallet_address", "payout_wallet_memo"]) {
  assert.ok(payoutMigration.includes(column), "Manual payout migration is missing " + column);
}
assert.ok(payoutMigration.includes("CREATE TABLE manual_payouts"));
assert.ok(payoutMigration.includes("tx_hash TEXT NOT NULL UNIQUE"));
assert.ok(APP_HTML.includes('id="webhookEventGramSent"'));
assert.ok(APP_HTML.includes("data-manual-payout"));
assert.ok(APP_HTML.includes("/api/v1/admin/invoices/"));
assert.ok(checkout.includes("manual transfer by the operator"));
assert.ok(checkout.includes("gram_delivery_status"));


assert.ok(index.includes('parseDecimalScaled(market.buy_price, 6, true)'), "Bitpin IRT prices must be scaled as micro-Toman.");
assert.ok(index.includes("calculateGramNano(netAmount, lockedPriceMicro)"), "Invoice GRAM amounts must use the tested integer conversion helper.");
assert.ok(index.includes("can_create_invoices"));
assert.ok(index.includes("blupal_invoice_creation_not_ready"));
assert.ok(!index.includes("testBitpinPrivateConnection"));
assert.ok(!bitpin.includes("BITPIN_API_KEY"));
assert.ok(!bitpin.includes("BITPIN_SECRET_KEY"));
assert.ok(!bitpin.includes("/api/v1/usr/authenticate/"));
assert.ok(!bitpin.includes("/api/v1/wlt/wallets/"));
for (const legacySetting of ["BITPIN_API_KEY","BITPIN_SECRET_KEY","BITPIN_LIVE_TRADING_ENABLED","TON_TREASURY_PRIVATE_KEY","TON_LIVE_PAYOUTS_ENABLED","LIVE_OPERATIONS_ENABLED"]) {
  assert.ok(index.includes(legacySetting), "Obsolete automated trading/signing setting must be purged: " + legacySetting);
}
assert.ok(!index.includes('"TON_TREASURY_PRIVATE_KEY","TON_RPC_API_KEY"'), "TON treasury private key must not be accepted or retained.");

for (const command of ["/start", "/help", "/status", "/invoice", "/wallet", "/api"]) {
  assert.ok(index.includes(command), "Missing Telegram bot command: " + command);
}
assert.ok(index.includes("setMyCommands"));
assert.ok(APP_HTML.includes('id="apiKeyForm"'));
assert.ok(APP_HTML.includes('id="webhookForm"'));
assert.ok(APP_HTML.includes("applyRequestedPage"));
assert.ok(APP_HTML.includes("api/v1/merchant/api-keys"));
assert.ok(APP_HTML.includes("api/v1/merchant/webhooks"));
assert.ok(!APP_HTML.includes("cfgBitpinApiKey"));
assert.ok(!APP_HTML.includes("cfgBitpinSecretKey"));
assert.ok(!APP_HTML.includes("bitpin_auth_http"));

assert.ok(index.includes("async function merchantBalance"), "Merchant net balance must be served from a dedicated API.");
assert.ok(index.includes("ledgerPostingStatements") && index.includes("unbalanced_ledger_transaction"), "Financial postings must use balanced ledger transactions.");
assert.ok(index.includes('idempotencyKey:"invoice-credit:"'), "Verified invoice credits must be idempotent.");
assert.ok(index.includes('idempotencyKey:"manual-payout:"'), "Manual payout ledger postings must be idempotent.");
assert.ok(index.includes("buildPayoutBreakdown") && index.includes("network_fee_gram_equivalent_required"), "Manual payout must deduct validated actual GRAM-equivalent fees.");
assert.ok(index.includes("insufficient_merchant_ledger_balance"), "Payout must be blocked if the ledger does not contain the invoice credit.");
for (const column of ["gross_gram_amount_nano","service_fee_gram_nano","spread_fee_gram_nano","exchange_fee_gram_nano","withdrawal_fee_gram_nano","network_fee_gram_nano","fiat_payment_fee_gram_nano","network_fee_ton_nano","other_fee_gram_nano"]) {
  assert.ok(ledgerMigration.includes(column), "Missing ledger migration column: " + column);
}
for (const account of ["system_gram_treasury","system_gram_service_fee_revenue","system_gram_spread_revenue","system_gram_exchange_fee_expense","system_gram_withdrawal_fee_expense","system_gram_network_fee_expense","system_gram_fiat_payment_fee_expense","system_gram_other_fee_expense"]) {
  assert.ok(ledgerMigration.includes(account), "Missing ledger account: " + account);
}
assert.ok(ledgerMigration.includes("0007_merchant_net_gram_ledger"));
assert.ok(ledgerMath.includes("parseGramAmountToNano") && ledgerMath.includes("buildInvoiceGramBreakdown"));
assert.ok(docs.includes("/api/v1/merchant/balance") && docs.includes("network_fee_gram"));
assert.ok(APP_HTML.includes('id="merchantBalanceBreakdown"') && APP_HTML.includes("/api/v1/merchant/balance"));
assert.ok(APP_HTML.includes("payoutNetworkEquivalentRequired") && APP_HTML.includes("data-payout-preview"));
for (const documentedRoute of [
  "/api/v1/public/market/gram",
  "/api/v1/merchant/wallets",
  "/api/v1/merchant/invoices",
  "/api/v1/merchant/balance",
  "/api/v1/merchant/webhooks",
  "invoice.gram_sent",
  "X-GRAM-PAY-Signature",
  "Idempotency-Key",
  "manual_settlement",
  "network_fee_ton"
]) {
  assert.ok(docs.includes(documentedRoute), "API reference is missing: " + documentedRoute);
}
for (const specItem of [
  "openapi: 3.1.0",
  "/api/v1/merchant/invoices:",
  "/api/v1/merchant/balance:",
  "/api/v1/merchant/wallets:",
  "/api/v1/merchant/webhooks:",
  "ApiKeyBearer:",
  "MerchantSessionCookie:",
  "WebhookCreateRequest:",
  "BalanceResponse:"
]) {
  assert.ok(openapi.includes(specItem), "OpenAPI contract is missing: " + specItem);
}
console.log("GRAM PAY merchant API, webhook, Telegram and market-only checks passed.");
