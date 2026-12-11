import assert from "node:assert/strict";
import {
  blupalCredentialStatus,
  createBlupalInvoice,
  getBlupalInvoice,
  BlupalApiError
} from "../src/blupal.js";

const originalFetch = globalThis.fetch;
const liveEnv = { BLUPAL_API_KEY: "blu_live_test-secret-not-real" };
try {
  assert.equal(blupalCredentialStatus(liveEnv).configured, true);
  assert.equal(blupalCredentialStatus({ BLUPAL_API_KEY: "blu_test_example" }).configured, false);
  assert.equal(blupalCredentialStatus({}).configured, false);

  let lastRequest;
  globalThis.fetch = async (url, init) => {
    lastRequest = { url: String(url), init };
    return new Response(JSON.stringify({
      success: true,
      invoice_id: 123456,
      amount: 1000000,
      final_amount: 1000456,
      status: "PENDING",
      payment_link: "https://blupal.top/payment/01ARZ3NDEKTSV4RRFFQ69G5FAV",
      card_number: "6219861012345678",
      mode: "live",
      expires_at: null
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const created = await createBlupalInvoice(liveEnv, 1000000);
  globalThis.fetch = async () => new Response(JSON.stringify({
    success: true,
    data: {
      invoice_id: "123457",
      amount: "1000000",
      final_amount: "1000999",
      status: "pending",
      card_number: "62198610-1234-5678",
      mode: "LIVE"
    }
  }), { status: 200, headers: { "content-type": "application/json" } });
  const wrapped = await createBlupalInvoice(liveEnv, 1000000);
  assert.equal(wrapped.invoice_id, "123457");
  assert.equal(wrapped.status, "PENDING");
  assert.equal(wrapped.mode, "live");
  assert.equal(wrapped.card_number, "6219861012345678");

  assert.equal(lastRequest.url, "https://blupal.top/api/v1/invoices/create");
  assert.equal(lastRequest.init.method, "POST");
  assert.equal(lastRequest.init.headers["X-API-Key"], liveEnv.BLUPAL_API_KEY);
  assert.deepEqual(JSON.parse(lastRequest.init.body), { amount: 1000000 });
  assert.equal(created.invoice_id, "123456");
  assert.equal(created.final_amount_irr, 1000456);
  assert.equal(created.mode, "live");
  assert.equal(created.card_number, "6219861012345678");
  assert.equal("payment_link" in created, false);

  globalThis.fetch = async (url, init) => {
    lastRequest = { url: String(url), init };
    return new Response(JSON.stringify({
      success: true, invoice_id: 123456, status: "PAID",
      transaction_id: 98765, amount: 1000000, final_amount: 1000456,
      mode: "live", expires_at: null
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const status = await getBlupalInvoice(liveEnv, "123456");
  assert.equal(lastRequest.url, "https://blupal.top/api/v1/invoices/123456");
  assert.equal(lastRequest.init.method, "GET");
  assert.equal(status.status, "PAID");
  assert.equal(status.transaction_id, "98765");

  globalThis.fetch = async () => new Response(JSON.stringify({
    success: true, invoice_id: 123456, amount: 1000000, final_amount: 1000456,
    status: "PENDING", payment_link: "https://evil.example/payment/abc",
    card_number: "6219861012345678", mode: "live"
  }), { status: 200, headers: { "content-type": "application/json" } });
  const directPayment = await createBlupalInvoice(liveEnv, 1000000);
  assert.equal(directPayment.card_number, "6219861012345678");
  assert.equal("payment_link" in directPayment, false);

  globalThis.fetch = async () => new Response(JSON.stringify({
    success: true, invoice_id: 123456, amount: 1000000, final_amount: 1000456,
    status: "PENDING", payment_link: "https://blupal.top/payment/abc",
    card_number: null, mode: "live"
  }), { status: 200, headers: { "content-type": "application/json" } });
  const missingCard = await createBlupalInvoice(liveEnv, 1000000);
  assert.equal(missingCard.card_number, null);

  let feeVerificationCalls = [];
  globalThis.fetch = async (url, init) => {
    feeVerificationCalls.push({ url: String(url), method: init?.method || "GET" });
    if (String(url).endsWith("/v1/invoices/create")) {
      return new Response(JSON.stringify({
        success: true, invoice_id: 73240, amount: 1000000, final_amount: 1020116,
        status: "PENDING", card_number: "6219861012345678", mode: "live"
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({
      success: true, invoice_id: 73240, amount: 1000000, final_amount: 1020116,
      status: "PENDING", mode: "live"
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const feeConfirmed = await createBlupalInvoice(liveEnv, 1000000);
  assert.equal(feeConfirmed.invoice_id, "73240");
  assert.equal(feeConfirmed.final_amount_irr, 1020116);
  assert.equal(feeVerificationCalls.length, 2);
  assert.ok(feeVerificationCalls[1].url.endsWith("/v1/invoices/73240"));
  assert.equal(feeVerificationCalls[1].method, "GET");

  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/v1/invoices/create")) {
      return new Response(JSON.stringify({
        success: true, invoice_id: 123456, amount: 1000000, final_amount: 1002000,
        status: "PENDING", card_number: "6219861012345678", mode: "live"
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({
      success: true, invoice_id: 123456, amount: 1000000, final_amount: 1002001,
      status: "PENDING", mode: "live"
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  await assert.rejects(async () => {
    try { await createBlupalInvoice(liveEnv, 1000000); }
    catch (error) {
      assert.equal(error instanceof BlupalApiError, true);
      assert.equal(error.providerInvoiceId, "123456");
      assert.equal(error.responseCardNumber, "6219861012345678");
      assert.equal(error.responseAmountIrr, 1000000);
      assert.equal(error.responseFinalAmountIrr, null);
      assert.equal(error.responseStatus, "PENDING");
      assert.equal(error.responseMode, "live");
      assert.match(error.code, /final_amount_status_verification_failed/);
      throw error;
    }
  }, /blupal_invalid_invoice_create_response/);

  globalThis.fetch = async () => { throw new Error("network unavailable"); };
  await assert.rejects(async () => {
    try { await createBlupalInvoice(liveEnv, 1000000); }
    catch (error) {
      assert.equal(error instanceof BlupalApiError, true);
      assert.equal(error.outcomeUnknown, true);
      throw error;
    }
  }, /blupal_network_outcome_unknown/);

  await assert.rejects(() => createBlupalInvoice({ BLUPAL_API_KEY: "blu_test_sandbox" }, 1000000), /blupal_live_key_required/);
  await assert.rejects(() => createBlupalInvoice(liveEnv, 99999), /blupal_amount_out_of_range/);
} finally {
  globalThis.fetch = originalFetch;
}
console.log("BluPal live adapter checks passed.");
