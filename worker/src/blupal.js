const API_BASE = "https://blupal.top/api";
const MIN_AMOUNT_IRR = 100000;
const MAX_AMOUNT_IRR = 500000000;

export class BlupalApiError extends Error {
  constructor(code, httpStatus = 502, outcomeUnknown = false, details = {}) {
    super(code);
    this.name = "BlupalApiError";
    this.code = code;
    this.httpStatus = httpStatus;
    this.outcomeUnknown = outcomeUnknown;
    this.providerInvoiceId = details.providerInvoiceId || null;
    this.responseAmountIrr = Number.isSafeInteger(details.responseAmountIrr) ? details.responseAmountIrr : null;
    this.responseFinalAmountIrr = Number.isSafeInteger(details.responseFinalAmountIrr) ? details.responseFinalAmountIrr : null;
    this.responseStatus = details.responseStatus || null;
    this.responseMode = details.responseMode || null;
    this.responseCardNumber = /^\d{16}$/.test(String(details.responseCardNumber || "")) ? String(details.responseCardNumber) : null;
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
  const rawPayload = await response.json().catch(() => null);
  const payload = rawPayload && rawPayload.data && typeof rawPayload.data === "object" && !Array.isArray(rawPayload.data)
    ? { ...rawPayload, ...rawPayload.data }
    : rawPayload;
  if (!response.ok) {
    const providerCode = String(payload?.error || payload?.message || "provider_error").replace(/[^a-z0-9_-]/gi, "").slice(0, 60);
    throw new BlupalApiError("blupal_http_" + response.status + "_" + providerCode, response.status, options.method === "POST" && (response.status >= 500 || response.status === 429));
  }
  if (!payload || payload.success !== true) {
    const providerCode = String(payload?.error || payload?.message || "invalid_provider_response").replace(/[^a-z0-9_-]/gi, "").slice(0, 60);
    throw new BlupalApiError("blupal_" + providerCode, 502, options.method === "POST");
  }
  return payload;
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
  const cardCandidate = String(payload.card_number || "").replace(/[\\s-]/g, "");
  const cardNumber = /^\d{16}$/.test(cardCandidate) ? cardCandidate : null;
  const status = String(payload.status || "").trim().toUpperCase();
  const mode = String(payload.mode || "").trim().toLowerCase();
  const invoiceIdValid = /^\d{1,20}$/.test(invoiceId);
  const amountValid = Number.isSafeInteger(amount) && amount === amountIrr;
  const finalAmountInteger = Number.isSafeInteger(finalAmount) && finalAmount >= amountIrr;
  const documentedFinalAmountRange = finalAmountInteger && finalAmount <= amountIrr + 999;
  let finalAmountVerifiedByStatus = false;
  // BluPal's published API example describes a 0-999 suffix, but its live
  // service can add a transaction fee as well. If the returned total is
  // outside the documented suffix, independently confirm the exact total
  // using the authenticated, read-only invoice-status endpoint before
  // exposing it as payable.
  if (finalAmountInteger && !documentedFinalAmountRange &&
      invoiceIdValid && amountValid && status === "PENDING" && mode === "live") {
    try {
      const verified = await getBlupalInvoice(env, invoiceId);
      finalAmountVerifiedByStatus = verified.invoice_id === invoiceId &&
        verified.amount_irr === amount &&
        verified.final_amount_irr === finalAmount &&
        verified.status === status &&
        verified.mode === mode;
    } catch {
      finalAmountVerifiedByStatus = false;
    }
  }
  const finalAmountValid = finalAmountInteger &&
    (documentedFinalAmountRange || finalAmountVerifiedByStatus);
  const invalidFields = [];
  if (!invoiceIdValid) invalidFields.push("invoice_id");
  if (!amountValid) invalidFields.push("amount");
  if (!Number.isSafeInteger(finalAmount)) invalidFields.push("final_amount_not_integer");
  else if (finalAmount < amountIrr) invalidFields.push("final_amount_below_amount");
  else if (!documentedFinalAmountRange && !finalAmountVerifiedByStatus) invalidFields.push("final_amount_status_verification_failed");
  if (status !== "PENDING") invalidFields.push("status");
  if (mode !== "live") invalidFields.push("mode");
  if (invalidFields.length) {
    const details = {
      providerInvoiceId: invoiceIdValid ? invoiceId : null,
      responseAmountIrr: Number.isSafeInteger(amount) ? amount : null,
      responseFinalAmountIrr: finalAmountValid ? finalAmount : null,
      responseStatus: status || null,
      responseMode: mode || null,
      responseCardNumber: cardNumber
    };
    console.warn("GRAM_PAY_BLUPAL_CREATE_RESPONSE_REJECTED", JSON.stringify({
      expectedAmountIrr: amountIrr,
      responseAmountIrr: details.responseAmountIrr,
      responseFinalAmountIrr: Number.isSafeInteger(finalAmount) ? finalAmount : null,
      responseStatus: status || null,
      responseMode: mode || null,
      providerInvoiceIdPresent: Boolean(details.providerInvoiceId),
      invalidFields
    }));
    throw new BlupalApiError("blupal_invalid_invoice_create_response_" + invalidFields.join("_"), 502, true, details);
  }
  return {
    invoice_id: invoiceId,
    amount_irr: amount,
    final_amount_irr: finalAmount,
    status,
    card_number: cardNumber,
    mode,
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
    status: String(payload.status || "").trim().toUpperCase(),
    transaction_id: payload.transaction_id == null ? null : String(payload.transaction_id),
    amount_irr: Number(payload.amount),
    final_amount_irr: Number(payload.final_amount),
    mode: String(payload.mode || "").trim().toLowerCase(),
    expires_at: payload.expires_at || null,
    payer_bank_name: payload.payer_bank_name || null
  };
}
