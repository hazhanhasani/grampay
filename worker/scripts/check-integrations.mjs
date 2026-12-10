import assert from "node:assert/strict";
import { DEFAULT_TON_RPC_URL, testTonRpcConnection, tonCenterMasterchainUrl } from "../src/ton-rpc.js";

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
