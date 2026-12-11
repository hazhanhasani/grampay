import { APP_HTML } from "../src/ui.js";
import { CHECKOUT_HTML } from "../src/checkout.js";
import { readFile } from "node:fs/promises";

const workerSource = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

const inlineScripts = [...APP_HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (inlineScripts.length !== 1) {
  throw new Error("Expected exactly one inline application script.");
}
new Function(inlineScripts[0][1]);

const requiredPages = [
  "dashboard", "invoices", "settlements", "wallet", "developers", "settings",
  "admin-dashboard", "admin-merchants", "admin-payments",
  "admin-reconciliation", "admin-settlements", "admin-risk", "admin-audit", "admin-integrations"
];
for (const page of requiredPages) {
  if (!APP_HTML.includes('id="page-' + page + '"')) {
    throw new Error("Missing UI page: " + page);
  }
}
if (!APP_HTML.includes('data-theme="dark"') || !APP_HTML.includes('id="mobileNav"')) {
  throw new Error("Theme or mobile navigation shell is missing.");
}
if (!APP_HTML.includes('id="adminIntegrationsContent"') || !APP_HTML.includes('id="refreshIntegrations"')) {
  throw new Error("Production integration status panel is missing.");
}
if (!APP_HTML.includes('id="integrationHealthGrid"') || !APP_HTML.includes('id="refreshAdminIntegrationHealth"')) {
  throw new Error("Dedicated live integration health center is missing.");
}
for (const provider of ["blupal","bitpin","ton","telegram"]) {
  if (!APP_HTML.includes('data-integration-test="' + provider + '"')) throw new Error("Missing live integration test control: " + provider);
}
if (!APP_HTML.includes('data-integration-test="bitpin">بررسی قیمت عمومی</button>')) {
  throw new Error("Bitpin public market-only test control is missing.");
}
if (["cfgBitpinApiKey","cfgBitpinSecretKey","BITPIN_API_KEY","BITPIN_SECRET_KEY","bitpin_auth_http","HTTP 406"].some(value => APP_HTML.includes(value))) {
  throw new Error("Private Bitpin credentials or authentication diagnostics must not appear in the Mini App.");
}
if (!APP_HTML.includes('lang === "fa" ? " تومان" : " Toman"')) {
  throw new Error("Toman-denominated invoice amounts must not be labelled as IRR in the English UI.");
}
if (!APP_HTML.includes("Bitpin فقط برای دریافت قیمت عمومی GRAM/IRT استفاده می‌شود")) {
  throw new Error("Bitpin must be described as a public market-data-only provider.");
}
if (!APP_HTML.includes("/api/v1/admin/integrations/test")) {
  throw new Error("Live integration test endpoint is not wired to the UI.");
}
if (!APP_HTML.includes("network_forbidden") || !APP_HTML.includes("دسترسی TON Center از این سرور رد شد")) {
  throw new Error("TON network-forbidden guidance is missing from integration diagnostics.");
}
if (!APP_HTML.includes("شناسه فاکتور واقعی Live برای تأیید اتصال") ||
    !APP_HTML.includes("صدور فاکتور قفل است")) {
  throw new Error("BluPal Live verification prerequisite is not actionable.");
}
if (!APP_HTML.includes("ارتباط خروجی Worker با سرورهای Bitpin برقرار نشد") ||
    !APP_HTML.includes("ارتباط خروجی Worker با TON Center برقرار نشد") ||
    !APP_HTML.includes("هیچ فاکتور آزمایشی ساخته نشد")) {
  throw new Error("Persian provider network and BluPal diagnostic guidance is missing.");
}
for (const element of ['id="adminIntegrationForm"','id="cfgBlupalApiKey"','id="cfgBlupalTestInvoiceId"','id="cfgBitpinApiBase"','id="cfgBitpinMarketSymbol"','id="cfgTonRpcUrl"','id="cfgTonRpcApiKey"','id="cfgTelegramBotToken"']) {
  if (!APP_HTML.includes(element)) throw new Error("Missing admin integration control: " + element);
}
if (APP_HTML.includes('id="cfgTonPrivateKey"') || APP_HTML.includes('id="cfgTonPayoutEnabled"')) {
  throw new Error("Manual TON settlement must not request a treasury private key or enable automated payouts.");
}
if (!APP_HTML.includes("tgWebAppData") || !APP_HTML.includes("restoreExistingSession")) {
  throw new Error("Telegram Mini App login recovery is missing.");
}
if (!APP_HTML.includes('id="gateLoadingNotice"') || !APP_HTML.includes('showGate("loading")')) {
  throw new Error("Mini App must show a neutral loading state instead of the merchant onboarding gate during authentication.");
}
if (!APP_HTML.includes('sessionToken=cookieSession?"cookie":cached') || !APP_HTML.includes('credentials:"same-origin"')) {
  throw new Error("Mini App must restore its secure HttpOnly cookie session when WebView storage is unavailable.");
}
if (!APP_HTML.includes('application.status === "approved"') || !APP_HTML.includes('showGate("activation"')) {
  throw new Error("Approved applications without an active membership must never be shown the new-application form.");
}
if (!workerSource.includes("function sessionTokenFromRequest") ||
    !workerSource.includes("gp_session=") ||
    !workerSource.includes("SameSite=Lax") ||
    !workerSource.includes('/api/v1/auth/logout')) {
  throw new Error("Secure persistent Mini App cookie session handling is incomplete.");
}
if (!workerSource.includes("BLUPAL_LAST_TEST_STATUS") ||
    !APP_HTML.includes("last_test_status") ||
    !APP_HTML.includes("endpoint_reachable_no_invoice")) {
  throw new Error("BluPal read-only test status must persist and remain stable after page refresh.");
}
if (APP_HTML.includes("pendingInvoiceIdempotencyKey") || !APP_HTML.includes('"gp-invoice-idempotency:"')) {
  throw new Error("Invoice retry keys must be isolated per user and amount.");
}
if (!APP_HTML.includes('invoice.card_number && invoice.status==="waiting_for_bank"')) {
  throw new Error("Unverified invoices must not expose destination card details.");
}
if (!APP_HTML.includes("شناسه فاکتور واقعی Live برای تأیید اتصال") || !APP_HTML.includes("blupalVerified")) {
  throw new Error("The admin UI must clearly show the required read-only BluPal Live verification gate.");
}
const mobileAdminNav = APP_HTML.slice(APP_HTML.indexOf('id="mobileAdminNav"'), APP_HTML.indexOf("</nav>", APP_HTML.indexOf('id="mobileAdminNav"')));
if (!mobileAdminNav.includes('data-page="admin-integrations"')) {
  throw new Error("Mobile admin navigation is missing the integration settings page.");
}
const applicationMarkup = APP_HTML.replace(/<script\b[\s\S]*?<\/script>/gi, "");
let openLabels = 0;
for (const token of applicationMarkup.match(/<\/?label\b[^>]*>/gi) || []) {
  if (/^<\/label/i.test(token)) {
    openLabels = Math.max(0, openLabels - 1);
  } else {
    if (openLabels > 0) throw new Error("Nested labels found in integration settings form.");
    openLabels += 1;
  }
}
if (openLabels !== 0) throw new Error("Unbalanced labels found in integration settings form.");
if (!APP_HTML.includes('id="blupalWebhookUrl"') || !APP_HTML.includes('id="copyBlupalWebhookUrl"')) {
  throw new Error("BluPal webhook callback control is missing.");
}
if (APP_HTML.includes("SIMULATION MODE") || APP_HTML.includes("حالت شبیه‌سازی") || APP_HTML.includes("simulation mode")) {
  throw new Error("Stale simulation-mode copy remains in the Mini App.");
}
const checkoutScript = [...CHECKOUT_HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (checkoutScript.length !== 1) throw new Error("Expected one checkout page script.");
new Function(checkoutScript[0][1]);
if (/blupal|بلوپال/i.test(CHECKOUT_HTML)) throw new Error("Provider branding must not appear on customer checkout.");
for (const element of ['id="cardHolderName"','id="cardNumber"','id="exactAmount"','id="copyCard"','id="copyAmount"','id="refresh"','class="amount-card"']) {
  if (!CHECKOUT_HTML.includes(element)) throw new Error("Premium checkout is missing required payment element: " + element);
}
if (!CHECKOUT_HTML.includes("data.card_holder_name") || !CHECKOUT_HTML.includes("holderMissingWarning")) {
  throw new Error("Checkout must display the configured recipient account holder name and clearly warn when it is missing.");
}
if (!CHECKOUT_HTML.includes("payment_available") || !CHECKOUT_HTML.includes("final_amount_irr")) {
  throw new Error("Checkout must continue using the verified server-provided payment amount and availability.");
}
const invoicePage = APP_HTML.slice(APP_HTML.indexOf('id="page-invoices"'), APP_HTML.indexOf('id="page-settlements"'));
if (/blupal|بلوپال|payment_link/i.test(invoicePage)) throw new Error("Provider branding or hosted payment link leaked into merchant invoice UI.");
const requiredOnboardingElements = [
  'id="merchantGate"',
  'id="merchantApplicationForm"',
  'id="gatePending"',
  'id="gateThemeToggle"',
  'id="adminApplicationsContent"',
  'id="merchantInvoiceForm"',
  'id="invoiceCreateSubmit"',
  'id="merchantInvoicesContent"',
  'id="merchantWalletForm"',
  'id="merchantWalletMemo"',
  'id="merchantWalletsContent"',
  'id="adminWalletsContent"',
  'id="apiKeyForm"',
  'id="apiKeyLabel"',
  'id="apiKeyExpiry"',
  'id="apiKeysContent"',
  'id="apiKeySecretResult"',
  'id="webhookForm"',
  'id="webhookUrl"',
  'id="webhooksContent"',
  'id="webhookSecretResult"',
  'id="developerDocs"'
];
for (const element of requiredOnboardingElements) {
  if (!APP_HTML.includes(element)) {
    throw new Error("Missing merchant onboarding element: " + element);
  }
}
if (!APP_HTML.includes("applyRequestedPage") || !APP_HTML.includes('new URLSearchParams(window.location.search || "").get("page")')) {
  throw new Error("Telegram Mini App deep-link navigation is missing.");
}
if (!APP_HTML.includes("/api/v1/merchant/api-keys") || !APP_HTML.includes("/api/v1/merchant/webhooks")) {
  throw new Error("Developer API key and webhook management endpoints are not wired.");
}
if (!APP_HTML.includes("invoiceCreateUnavailable") || !APP_HTML.includes("مجوز صدور فاکتور")) {
  throw new Error("BluPal invoice creation readiness guidance is missing.");
}
if (!APP_HTML.includes('id="cfgBlupalCardHolderName"') || !APP_HTML.includes("cfgBlupalCardHolderName")) {
  throw new Error("Admin integration settings must expose the recipient account holder name.");
}

for (const element of ['id="merchantBalanceBreakdown"','id="balanceNetGram"','id="merchantWalletBalance"','id="balanceNetworkTonFee"']) {
  if (!APP_HTML.includes(element)) throw new Error("Missing ledger balance UI element: " + element);
}
if (!APP_HTML.includes("/api/v1/merchant/balance") || !APP_HTML.includes("loadMerchantBalance")) {
  throw new Error("Merchant dashboard must load its ledger-backed balance.");
}
if (!APP_HTML.includes("balanceFiatPaymentFeeGram") || !APP_HTML.includes("payoutFiatFee")) {
  throw new Error("Fiat gateway costs must be visible and editable in GRAM-equivalent form.");
}
if (!APP_HTML.includes("payoutNetworkEquivalentRequired") || !APP_HTML.includes("payoutNetPreview")) {
  throw new Error("Manual payout UI must validate TON fee equivalents and preview the net transfer amount.");
}
const documentationSections = [
  'id="developerDocs"',
  'id="gp-doc-start"',
  'id="gp-doc-model"',
  'id="gp-doc-auth"',
  'id="gp-doc-requests"',
  'id="gp-doc-endpoints"',
  'id="gp-doc-invoices"',
  'id="gp-doc-wallets"',
  'id="gp-doc-balance"',
  'id="gp-doc-webhooks"',
  'id="gp-doc-signature"',
  'id="gp-doc-errors"',
  'id="gp-doc-security"',
  'data-doc-copy="gp-doc-curl"',
  'data-doc-copy="gp-doc-signature-node"',
  'https://github.com/hazhanhasani/grampay/blob/main/docs/openapi.yaml'
];
for (const item of documentationSections) {
  if (!APP_HTML.includes(item)) throw new Error("Developer documentation portal is missing: " + item);
}
if (!APP_HTML.includes("HMAC_SHA256(webhook_secret, timestamp + \".\" + raw_request_body)") ||
    !APP_HTML.includes("invoice.payment_confirmed") ||
    !APP_HTML.includes("invoice.gram_sent")) {
  throw new Error("Developer documentation must describe signed webhook events and manual GRAM settlement.");
}
console.log("GRAM PAY UI syntax, page, onboarding and premium checkout checks passed.");
