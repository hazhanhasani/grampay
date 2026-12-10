import assert from "node:assert/strict";
import { getGramMarketQuote, bitpinCredentialStatus, testBitpinPrivateConnection } from "../src/bitpin.js";

const originalFetch = globalThis.fetch;
try {
  const requested = [];
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    if (String(url).endsWith("/api/v1/mkt/markets/")) {
      return new Response(JSON.stringify([
        { symbol: "GRAM_IRT", name: "Gram/Toman", base: "GRAM", quote: "IRT", tradable: true, suspended: false }
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (String(url).endsWith("/api/v1/mth/orderbook/GRAM_IRT/")) {
      return new Response(JSON.stringify({
        asks: [["230000", "12.5"]],
        bids: [["229500", "9.2"]]
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error("Unexpected Bitpin URL");
  };

  const quote = await getGramMarketQuote({});
  assert.equal(quote.symbol, "GRAM_IRT");
  assert.equal(quote.asset_symbol, "GRAM");
  assert.equal(quote.network_code, "TON");
  assert.equal(quote.buy_price, "230000");
  assert.equal(quote.sell_price, "229500");
  assert.equal(quote.api_base, "https://api.bitpin.org");
  assert.equal(requested.length, 2);

  const fallbackRequests = [];
  globalThis.fetch = async (url) => {
    fallbackRequests.push(String(url));
    if (String(url).startsWith("https://api.bitpin.org/")) throw new Error("primary host unavailable");
    if (String(url).endsWith("/api/v1/mkt/markets/")) {
      return new Response(JSON.stringify([
        { symbol: "GRAM_IRT", name: "Gram/Toman", base: "GRAM", quote: "IRT", tradable: true, suspended: false }
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (String(url).endsWith("/api/v1/mth/orderbook/GRAM_IRT/")) {
      return new Response(JSON.stringify({ asks: [["230000", "12.5"]], bids: [["229500", "9.2"]] }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    throw new Error("Unexpected Bitpin fallback URL");
  };
  const fallbackQuote = await getGramMarketQuote({});
  assert.equal(fallbackQuote.api_base, "https://api.bitpin.ir");
  assert.equal(fallbackRequests.some(url => url.startsWith("https://api.bitpin.org/")), true);
  assert.equal(fallbackRequests.every(url => url.startsWith("https://api.bitpin.org/") || url.startsWith("https://api.bitpin.ir/")), true);

  const status = bitpinCredentialStatus({ BITPIN_API_KEY: "key", BITPIN_SECRET_KEY: "secret" });
  assert.equal(status.configured, true);
  assert.equal(status.market_symbol, "GRAM_IRT");

  const privateRequests = [];
  globalThis.fetch = async (url, options = {}) => {
    privateRequests.push({ url: String(url), options });
    if (String(url).endsWith("/api/v1/usr/authenticate/")) {
      assert.deepEqual(JSON.parse(options.body), { api_key: "key", secret_key: "secret" });
      return new Response(JSON.stringify({ access: "temporary-access-token", refresh: "temporary-refresh-token" }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    if (String(url).endsWith("/api/v1/wlt/wallets/")) {
      assert.equal(options.headers.Authorization, "Bearer temporary-access-token");
      return new Response(JSON.stringify([{ asset: "IRT", balance: "999999", frozen: "0" }]), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    throw new Error("Unexpected authenticated Bitpin URL");
  };
  const privateStatus = await testBitpinPrivateConnection({
    BITPIN_API_KEY: "key", BITPIN_SECRET_KEY: "secret"
  }, "https://api.bitpin.ir");
  assert.equal(privateStatus.authenticated, true);
  assert.equal(privateStatus.api_base, "https://api.bitpin.ir");
  assert.equal(privateStatus.wallet_count, 1);
  assert.equal(privateRequests.length, 2);
  assert.equal(JSON.stringify(privateStatus).includes("999999"), false);

  const privateFallbackRequests = [];
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    privateFallbackRequests.push({ url: target, options });
    if (target.startsWith("https://api.bitpin.org/")) throw new Error("primary host unavailable");
    if (target.endsWith("/api/v1/mkt/markets/")) {
      return new Response(JSON.stringify([{ symbol: "OTHER_IRT", tradable: true }]), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    if (target.endsWith("/api/v1/usr/authenticate/")) {
      return new Response(JSON.stringify({ access: "fallback-access-token" }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    if (target.endsWith("/api/v1/wlt/wallets/")) {
      assert.equal(options.headers.Authorization, "Bearer fallback-access-token");
      return new Response(JSON.stringify([]), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    throw new Error("Unexpected private fallback URL");
  };
  const privateFallbackStatus = await testBitpinPrivateConnection({
    BITPIN_API_KEY: "key", BITPIN_SECRET_KEY: "secret"
  });
  assert.equal(privateFallbackStatus.authenticated, true);
  assert.equal(privateFallbackStatus.api_base, "https://api.bitpin.ir");
  assert.equal(privateFallbackStatus.wallet_count, 0);
  assert.equal(privateFallbackRequests.filter(item => item.url.endsWith("/api/v1/usr/authenticate/")).length, 1);
  assert.equal(privateFallbackRequests.some(item => item.url.startsWith("https://api.bitpin.org/")), true);

  await assert.rejects(() => testBitpinPrivateConnection({}), /bitpin_credentials_missing/);

  globalThis.fetch = async () => { throw Object.assign(new Error("socket hang up"), { cause: { code: "ECONNRESET" } }); };
  await assert.rejects(() => testBitpinPrivateConnection({
    BITPIN_API_KEY: "key", BITPIN_SECRET_KEY: "secret"
  }), /bitpin_network_unavailable:connection_failure/);

  globalThis.fetch = async () => new Response(JSON.stringify({ detail: "IP not allowed" }), {
    status: 403, headers: { "content-type": "application/json" }
  });
  await assert.rejects(() => testBitpinPrivateConnection({
    BITPIN_API_KEY: "key", BITPIN_SECRET_KEY: "secret"
  }, "https://api.bitpin.org"), /bitpin_auth_http_403/);

  globalThis.fetch = async () => new Response(JSON.stringify([
    { symbol: "GRAM_IRT", tradable: false, suspended: true }
  ]), { status: 200, headers: { "content-type": "application/json" } });
  await assert.rejects(() => getGramMarketQuote({}), /bitpin_gram_market_suspended/);

  globalThis.fetch = async () => new Response(JSON.stringify([
    { symbol: "TON_IRT", tradable: true, suspended: false }
  ]), { status: 200, headers: { "content-type": "application/json" } });
  await assert.rejects(() => getGramMarketQuote({}), /bitpin_gram_market_not_listed/);
} finally {
  globalThis.fetch = originalFetch;
}

console.log("GRAM PAY Bitpin market adapter checks passed.");
