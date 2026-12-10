const API_BASE = "https://blupal.top/api";
const MIN_AMOUNT_IRR = 100000;
const MAX_AMOUNT_IRR = 500000000;

export class BlupalApiError extends Error {
  constructor(code, httpStatus = 502, outcomeUnknown = false) {
    super(code);
    this.name = "BlupalApiError";
    this.code = code;
    this.httpStatus = httpStatus;
    this.outcomeUnknown = outcomeUnknown;
  }
}

export function blupalCredentialStatus(env) {
  const key = String(env.BLUPAL_API_KEY || "").trim();
  const keyMode = key.startsWith("blu_live_") ? "live" : key.startsWith("blu_test_") ? "sandbox" : key ? "invalid" : "missing";
  return {
    configured: keyMode === "live",
    key_present: Boolean(key),
    key_mode: keyMode,
    api_base: API_BASE,
    invoice_adapter_implemented: true,
    webhook_verification: "server_side_invoice_status_lookup"
  };
}

function liveApiKey(env) {
  const status = blupalCredentialStatus(env);
  if (!status.configured) {
    throw new BlupalApiError(status.key_mode === "sandbox" ? "blupal_live_key_required" : "blupal_api_key_not_configured", 503, false);
  }
  return String(env.BLUPAL_API_KEY).trim();
}

async function blupalRequest(env, path, options = {}) {
  const key = liveApiKey(env);
  if (!/^\/v1\/invoices(?:\/create|\/\d+)?$/.test(path)) throw new BlupalApiError("blupal_invalid_endpoint", 500, false);
  let response;
  try {
    response = await fetch(API_BASE + path, {
      method: options.method || "GET",
      headers: {
        "accept": "application/json",
        "X-API-Key": key,
        ...(options.body ? { "content-type": "application/json" } : {})
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    throw new BlupalApiError("blupal_network_outcome_unknown", 502, options.method === "POST");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const providerCode = String(payload?.error || "provider_error").replace(/[^a-z0-9_-]/gi, "").slice(0, 60);
    throw new BlupalApiError("blupal_http_" + response.status + "_" + providerCode, response.status, options.method === "POST" && (response.status >= 500 || response.status === 429));
  }
  if (!payload || payload.success !== true) {
    const providerCode = String(payload?.error || "invalid_provider_response").replace(/[^a-z0-9_-]/gi, "").slice(0, 60);
    throw new BlupalApiError("blupal_" + providerCode, 502, options.method === "POST");
  }
  return payload;
}

function safePaymentLink(value) {
  let url;
  try { url = new URL(String(value || "")); } catch { return null; }
  if (url.protocol !== "https:" || url.hostname !== "blupal.top" || !url.pathname.startsWith("/payment/") || url.username || url.password) return null;
  return url.toString();
}

export async function createBlupalInvoice(env, amountIrr) {
  if (!Number.isSafeInteger(amountIrr) || amountIrr < MIN_AMOUNT_IRR || amountIrr > MAX_AMOUNT_IRR) {
    throw new BlupalApiError("blupal_amount_out_of_range", 400, false);
  }
  const payload = await blupalRequest(env, "/v1/invoices/create", {
    method: "POST",
    body: { amount: amountIrr }
  });
  const invoiceId = String(payload.invoice_id ?? "");
  const amount = Number(payload.amount);
  const finalAmount = Number(payload.final_amount);
  const paymentLink = safePaymentLink(payload.payment_link);
  if (!/^\d{1,20}$/.test(invoiceId) ||
      amount !== amountIrr ||
      !Number.isSafeInteger(finalAmount) ||
      finalAmount < amountIrr ||
      finalAmount > amountIrr + 999 ||
      payload.status !== "PENDING" ||
      payload.mode !== "live" ||
      !paymentLink) {
    throw new BlupalApiError("blupal_invalid_invoice_create_response", 502, true);
  }
  return {
    invoice_id: invoiceId,
    amount_irr: amount,
    final_amount_irr: finalAmount,
    status: payload.status,
    payment_link: paymentLink,
    card_number: /^\d{16}$/.test(String(payload.card_number || "")) ? String(payload.card_number) : null,
    mode: payload.mode,
    expires_at: payload.expires_at || null
  };
}

export async function getBlupalInvoice(env, invoiceId) {
  const id = String(invoiceId || "");
  if (!/^\d{1,20}$/.test(id)) throw new BlupalApiError("blupal_invalid_invoice_id", 400, false);
  const payload = await blupalRequest(env, "/v1/invoices/" + id);
  if (String(payload.invoice_id ?? "") !== id) throw new BlupalApiError("blupal_invoice_id_mismatch", 502, false);
  return {
    invoice_id: id,
    status: String(payload.status || "").toUpperCase(),
    transaction_id: payload.transaction_id == null ? null : String(payload.transaction_id),
    amount_irr: Number(payload.amount),
    final_amount_irr: Number(payload.final_amount),
    mode: String(payload.mode || ""),
    expires_at: payload.expires_at || null,
    payer_bank_name: payload.payer_bank_name || null
  };
}
