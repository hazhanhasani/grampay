import assert from "node:assert/strict";
import { getGramMarketQuote, bitpinCredentialStatus } from "../src/bitpin.js";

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
  assert.equal(requested.length, 2);

  const status = bitpinCredentialStatus({ BITPIN_API_KEY: "key", BITPIN_SECRET_KEY: "secret" });
  assert.equal(status.configured, true);
  assert.equal(status.market_symbol, "GRAM_IRT");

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
