import { APP_HTML } from "../src/ui.js";

const inlineScripts = [...APP_HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (inlineScripts.length !== 1) {
  throw new Error("Expected exactly one inline application script.");
}
new Function(inlineScripts[0][1]);

const requiredPages = [
  "dashboard", "invoices", "settlements", "wallet", "developers", "settings",
  "admin-dashboard", "admin-merchants", "admin-payments",
  "admin-reconciliation", "admin-settlements", "admin-risk", "admin-audit"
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
if (APP_HTML.includes("SIMULATION MODE") || APP_HTML.includes("حالت شبیه‌سازی") || APP_HTML.includes("simulation mode")) {
  throw new Error("Stale simulation-mode copy remains in the Mini App.");
}
const requiredOnboardingElements = [
  'id="merchantGate"',
  'id="merchantApplicationForm"',
  'id="gatePending"',
  'id="gateThemeToggle"',
  'id="adminApplicationsContent"',
  'id="merchantInvoiceForm"',
  'id="invoiceCreateSubmit"',
  'id="merchantInvoicesContent"'
];
for (const element of requiredOnboardingElements) {
  if (!APP_HTML.includes(element)) {
    throw new Error("Missing merchant onboarding element: " + element);
  }
}
console.log("GRAM PAY UI syntax, page and onboarding checks passed.");
