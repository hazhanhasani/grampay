import assert from "node:assert/strict";
import { getGramMarketQuote } from "../src/bitpin.js";

const originalFetch = globalThis.fetch;
const marketRows = [
  { code: "GRAM_IRT", title: "Gram/Toman", title_fa: "گرام/تومان", currency1: { code: "GRAM" }, currency2: { code: "IRT", title: "Toman", title_fa: "تومان" }, tradable: true, suspended: false }
];
const orderBook = { asks: [["230000", "12.5"]], bids: [["229500", "9.2"]] };
try {
  const requested = [];
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    if (String(url).endsWith("/api/v1/mkt/markets/")) {
      return new Response(JSON.stringify({ count: 1, results: marketRows }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (String(url).endsWith("/api/v1/mth/orderbook/GRAM_IRT/")) {
      return new Response(JSON.stringify(orderBook), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error("Unexpected Bitpin endpoint");
  };
  const quote = await getGramMarketQuote({});
  assert.equal(quote.symbol, "GRAM_IRT");
  assert.equal(quote.asset_symbol, "GRAM");
  assert.equal(quote.network_code, "TON");
  assert.equal(quote.buy_price, "230000");
  assert.equal(quote.quote_currency, "IRT");
  assert.equal(quote.market_name, "گرام/تومان");
  assert.equal(quote.sell_price, "229500");
  assert.equal(quote.api_base, "https://api.bitpin.org");
  assert.equal(requested.length, 2);
  assert.equal(requested.every(url => !/authenticate|wallets|withdraw|orders/i.test(url)), true);

  const fallbackRequests = [];
  globalThis.fetch = async (url) => {
    const target = String(url);
    fallbackRequests.push(target);
    if (target.startsWith("https://api.bitpin.org/")) throw Object.assign(new Error("network unavailable"), { cause: { code: "ECONNRESET" } });
    if (target.endsWith("/api/v1/mkt/markets/")) {
      return new Response(JSON.stringify({ count: 1, results: marketRows }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (target.endsWith("/api/v1/mth/orderbook/GRAM_IRT/")) {
      return new Response(JSON.stringify(orderBook), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error("Unexpected Bitpin fallback endpoint");
  };
  const fallbackQuote = await getGramMarketQuote({});
  assert.equal(fallbackQuote.api_base, "https://api.bitpin.ir");
  assert.equal(fallbackRequests.some(url => url.startsWith("https://api.bitpin.org/")), true);
  assert.equal(fallbackRequests.some(url => url.startsWith("https://api.bitpin.ir/")), true);

  const retryableRequests = [];
  globalThis.fetch = async (url) => {
    const target = String(url);
    retryableRequests.push(target);
    if (target.startsWith("https://api.bitpin.org/")) {
      return new Response(JSON.stringify({ detail: "Service unavailable" }), { status: 503, headers: { "content-type": "application/json" } });
    }
    if (target.endsWith("/api/v1/mkt/markets/")) {
      return new Response(JSON.stringify({ count: 1, results: marketRows }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (target.endsWith("/api/v1/mth/orderbook/GRAM_IRT/")) {
      return new Response(JSON.stringify(orderBook), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error("Unexpected retryable fallback endpoint");
  };
  const retryableQuote = await getGramMarketQuote({});
  assert.equal(retryableQuote.api_base, "https://api.bitpin.ir");
  assert.equal(retryableRequests.length, 3, "HTTP 5xx should fall back to the next public Bitpin host.");

  let attempts = 0;
  globalThis.fetch = async () => {
    attempts += 1;
    return new Response(JSON.stringify({ detail: "Forbidden" }), { status: 403, headers: { "content-type": "application/json" } });
  };
  await assert.rejects(() => getGramMarketQuote({}), /bitpin_http_403/);
  assert.equal(attempts, 1, "HTTP/API errors must not be retried on alternate hosts");

  globalThis.fetch = async () => new Response(JSON.stringify([
    { code: "GRAM_IRT", currency2: { code: "IRT" }, tradable: false, suspended: true }
  ]), { status: 200, headers: { "content-type": "application/json" } });
  await assert.rejects(() => getGramMarketQuote({}), /bitpin_gram_market_suspended/);

  globalThis.fetch = async () => new Response(JSON.stringify([
    { code: "TON_IRT", currency2: { code: "IRT" }, tradable: true, suspended: false }
  ]), { status: 200, headers: { "content-type": "application/json" } });
  await assert.rejects(() => getGramMarketQuote({}), /bitpin_gram_market_not_listed/);

  await assert.rejects(() => getGramMarketQuote({ BITPIN_API_BASE: "https://evil.example" }), /bitpin_invalid_api_base/);
  await assert.rejects(() => getGramMarketQuote({ BITPIN_MARKET_SYMBOL: "bad symbol" }), /bitpin_invalid_market_symbol/);
} finally {
  globalThis.fetch = originalFetch;
}
console.log("GRAM PAY Bitpin public market-only adapter checks passed.");
