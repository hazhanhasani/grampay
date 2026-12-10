import assert from "node:assert/strict";
import { DEFAULT_TON_RPC_URL, testTonRpcConnection, tonCenterMasterchainUrl } from "../src/ton-rpc.js";
import { classifyBitpinPrivateFailure, classifyFetchFailure, classifyTonRpcFailure, isValidTelegramBotToken } from "../src/integration-helpers.js";

assert.equal(isValidTelegramBotToken("123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk"), true);
assert.equal(isValidTelegramBotToken("1234:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk"), false);
assert.equal(isValidTelegramBotToken("not-a-telegram-token"), false);
assert.equal(classifyTonRpcFailure("ton_rpc_not_configured"), "not_configured");
assert.equal(classifyTonRpcFailure("ton_rpc_auth_failed"), "authentication_failed");
assert.equal(classifyTonRpcFailure("ton_rpc_rate_limited"), "rate_limited");
assert.equal(classifyTonRpcFailure("ton_rpc_network_forbidden"), "network_forbidden");
assert.equal(classifyTonRpcFailure("unexpected_error"), "unreachable");
assert.equal(classifyBitpinPrivateFailure("bitpin_credentials_missing"), "credentials_missing");
assert.equal(classifyBitpinPrivateFailure("bitpin_auth_http_401"), "authentication_failed");
assert.equal(classifyBitpinPrivateFailure("bitpin_auth_http_403"), "authentication_failed");
assert.equal(classifyBitpinPrivateFailure("bitpin_auth_http_406"), "authentication_failed");
assert.equal(classifyBitpinPrivateFailure("bitpin_auth_http_429"), "rate_limited");
assert.equal(classifyBitpinPrivateFailure("unexpected_error"), "unreachable");
assert.equal(classifyFetchFailure({ name: "TimeoutError" }), "timeout");
assert.equal(classifyFetchFailure({ name: "TypeError", message: "redirect mode is error" }), "redirect_blocked");
assert.equal(classifyFetchFailure({ name: "TypeError", message: "fetch failed", cause: { code: "ENOTFOUND" } }), "dns_failure");
assert.equal(classifyFetchFailure({ name: "TypeError", message: "fetch failed", cause: { code: "ECONNRESET" } }), "connection_failure");
assert.equal(classifyFetchFailure({ name: "TypeError", message: "fetch failed" }), "fetch_failed");

assert.equal(DEFAULT_TON_RPC_URL, "https://toncenter.com/api/v2");
assert.equal(tonCenterMasterchainUrl(""), "https://toncenter.com/api/v2/getMasterchainInfo");
assert.equal(
  tonCenterMasterchainUrl("https://toncenter.com/api/v2"),
  "https://toncenter.com/api/v2/getMasterchainInfo"
);
assert.equal(
  tonCenterMasterchainUrl("https://toncenter.com"),
  "https://toncenter.com/api/v2/getMasterchainInfo"
);
assert.equal(
  tonCenterMasterchainUrl("https://toncenter.com/api/v2/getMasterchainInfo"),
  "https://toncenter.com/api/v2/getMasterchainInfo"
);
assert.throws(() => tonCenterMasterchainUrl("http://toncenter.com/api/v2"), /ton_rpc_unsupported_endpoint/);
assert.throws(() => tonCenterMasterchainUrl("https://localhost/api/v2"), /ton_rpc_unsupported_endpoint/);
assert.throws(() => tonCenterMasterchainUrl("https://example.com/api/v2"), /ton_rpc_unsupported_endpoint/);
assert.throws(() => tonCenterMasterchainUrl("https://toncenter.com/api/v2?api_key=secret"), /ton_rpc_unsupported_endpoint/);

const originalFetch = globalThis.fetch;
try {
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), init };
    return new Response(JSON.stringify({ ok: true, result: { last: { seqno: 123456 } } }), {
      status: 200, headers: { "content-type": "application/json" }
    });
  };
  const status = await testTonRpcConnection({
    TON_RPC_URL: "https://toncenter.com/api/v2",
    TON_RPC_API_KEY: "test-api-key"
  });
  assert.equal(request.url, "https://toncenter.com/api/v2/getMasterchainInfo");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.body, "{}");
  assert.equal(request.init.headers["X-API-Key"], "test-api-key");
  assert.equal(status.network, "mainnet");
  assert.equal(status.block_seqno, 123456);

  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, error: "API key does not exist" }), {
    status: 401, headers: { "content-type": "application/json" }
  });
  await assert.rejects(() => testTonRpcConnection({ TON_RPC_URL: "https://toncenter.com/api/v2", TON_RPC_API_KEY: "bad" }), /ton_rpc_auth_failed/);

  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, error: "Forbidden" }), {
    status: 403, headers: { "content-type": "application/json" }
  });
  await assert.rejects(() => testTonRpcConnection({}), /ton_rpc_network_forbidden/);

  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, error: "Rate limited" }), {
    status: 429, headers: { "content-type": "application/json" }
  });
  await assert.rejects(() => testTonRpcConnection({}), /ton_rpc_rate_limited/);

  globalThis.fetch = async () => { throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }); };
  await assert.rejects(() => testTonRpcConnection({}), /ton_rpc_network_unavailable:timeout/);

  globalThis.fetch = async (url, init) => {
    request = { url: String(url), init };
    return new Response(JSON.stringify({ ok: true, result: { last: { seqno: 123457 } } }), {
      status: 200, headers: { "content-type": "application/json" }
    });
  };
  const defaultStatus = await testTonRpcConnection({});
  assert.equal(request.url, DEFAULT_TON_RPC_URL + "/getMasterchainInfo");
  assert.equal(request.init.method, "POST");
  assert.equal(defaultStatus.network, "mainnet");
  assert.equal(defaultStatus.block_seqno, 123457);
} finally {
  globalThis.fetch = originalFetch;
}

console.log("GRAM PAY read-only integration connection checks passed.");
