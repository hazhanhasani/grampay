import { classifyFetchFailure } from "./integration-helpers.js";
const DEFAULT_BASE = "https://api.bitpin.org";
const ALLOWED_HOSTS = new Set(["api.bitpin.org", "api.bitpin.ir", "api.bitpin.market"]);

function baseUrl(env) {
  const value = String(env.BITPIN_API_BASE || DEFAULT_BASE).replace(/\/+$/, "");
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error("bitpin_invalid_api_base"); }
  if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error("bitpin_invalid_api_base");
  }
  return value;
}

function baseUrlCandidates(env) {
  const primary = baseUrl(env);
  const alternatives = Array.from(ALLOWED_HOSTS, host => "https://" + host)
    .filter(candidate => candidate !== primary);
  return [primary, ...alternatives];
}

function unwrap(payload) {
  if (payload && typeof payload === "object" && "body" in payload) return payload.body;
  if (payload && typeof payload === "object" && "data" in payload && Array.isArray(payload.data)) return payload.data;
  return payload;
}

async function getJson(url) {
  let response;
  try {
    response = await fetch(url, {
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(8000)
    });
  } catch (error) {
    const reason = classifyFetchFailure(error);
    let host = "unknown";
    try { host = new URL(url).hostname; } catch {}
    console.warn("GRAM_PAY_BITPIN_FETCH_FAILURE", host, reason);
    throw new Error("bitpin_network_unavailable:" + reason + ":" + host);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error("bitpin_http_" + response.status);
  return unwrap(payload);
}

async function findReachableBitpinApiBase(env) {
  let lastNetworkError = null;
  for (const base of baseUrlCandidates(env)) {
    try {
      const payload = await getJson(base + "/api/v1/mkt/markets/");
      const markets = Array.isArray(payload) ? payload : Array.isArray(payload?.results) ? payload.results : null;
      if (!markets) throw new Error("bitpin_market_invalid_response");
      return base;
    } catch (error) {
      if (String(error?.message || "").startsWith("bitpin_network_unavailable")) {
        lastNetworkError = error;
        continue;
      }
      throw error;
    }
  }
  throw lastNetworkError || new Error("bitpin_network_unavailable");
}

function validLevel(level) {
  if (!Array.isArray(level) || level.length < 2) return false;
  const price = String(level[0] ?? "");
  const quantity = String(level[1] ?? "");
  return /^\d+(?:\.\d+)?$/.test(price) && Number(price) > 0 &&
    /^\d+(?:\.\d+)?$/.test(quantity) && Number(quantity) > 0;
}

export async function getGramMarketQuote(env) {
  const symbol = String(env.BITPIN_MARKET_SYMBOL || "GRAM_IRT").trim().toUpperCase().replace("/", "_");
  if (!/^[A-Z0-9]+_[A-Z0-9]+$/.test(symbol)) throw new Error("bitpin_invalid_market_symbol");

  let lastNetworkError = null;
  for (const base of baseUrlCandidates(env)) {
    try {
      const marketsPayload = await getJson(base + "/api/v1/mkt/markets/");
      const markets = Array.isArray(marketsPayload) ? marketsPayload : Array.isArray(marketsPayload?.results) ? marketsPayload.results : [];
      const market = markets.find(item => String(item?.symbol || "").toUpperCase() === symbol);
      if (!market) throw new Error("bitpin_gram_market_not_listed");
      if (market.tradable === false || market.suspended === true) throw new Error("bitpin_gram_market_suspended");

      const bookPayload = await getJson(base + "/api/v1/mth/orderbook/" + encodeURIComponent(symbol) + "/");
      const book = bookPayload?.data && typeof bookPayload.data === "object" ? bookPayload.data : bookPayload;
      const ask = Array.isArray(book?.asks) ? book.asks.find(validLevel) : null;
      const bid = Array.isArray(book?.bids) ? book.bids.find(validLevel) : null;
      if (!ask || !bid) throw new Error("bitpin_orderbook_unavailable");

      return {
        provider: "bitpin",
        api_base: base,
        symbol,
        asset_symbol: "GRAM",
        network_code: "TON",
        quote_currency: String(market.quote || "IRT"),
        market_name: String(market.name || "GRAM/IRT"),
        buy_price: String(ask[0]),
        sell_price: String(bid[0]),
        buy_depth: String(ask[1]),
        sell_depth: String(bid[1]),
        tradable: market.tradable !== false && market.suspended !== true,
        observed_at: new Date().toISOString()
      };
    } catch (error) {
      if (String(error?.message || "").startsWith("bitpin_network_unavailable")) {
        lastNetworkError = error;
        continue;
      }
      throw error;
    }
  }
  throw lastNetworkError || new Error("bitpin_network_unavailable");
}
export function bitpinCredentialStatus(env) {
  return {
    configured: Boolean(env.BITPIN_API_KEY && env.BITPIN_SECRET_KEY),
    api_base: baseUrl(env),
    market_symbol: String(env.BITPIN_MARKET_SYMBOL || "GRAM_IRT").trim().toUpperCase().replace("/", "_")
  };
}


async function privateJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(8000)
    });
  } catch (error) {
    const reason = classifyFetchFailure(error);
    let host = "unknown";
    try { host = new URL(url).hostname; } catch {}
    console.warn("GRAM_PAY_BITPIN_PRIVATE_FETCH_FAILURE", host, reason);
    throw new Error("bitpin_network_unavailable:" + reason + ":" + host);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const prefix = options.method === "POST" ? "bitpin_auth_http_" : "bitpin_wallet_http_";
    throw new Error(prefix + response.status);
  }
  return unwrap(payload);
}

export async function testBitpinPrivateConnection(env, apiBaseOverride = null) {
  const apiKey = String(env.BITPIN_API_KEY || "").trim();
  const secretKey = String(env.BITPIN_SECRET_KEY || "").trim();
  if (!apiKey || !secretKey) throw new Error("bitpin_credentials_missing");

  const base = apiBaseOverride
    ? baseUrl(Object.assign(Object.create(env), { BITPIN_API_BASE: apiBaseOverride }))
    : await findReachableBitpinApiBase(env);
  const tokens = await privateJson(base + "/api/v1/usr/authenticate/", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ api_key: apiKey, secret_key: secretKey })
  });
  const accessToken = String(tokens?.access || "").trim();
  if (!accessToken) throw new Error("bitpin_auth_invalid_response");

  const wallets = await privateJson(base + "/api/v1/wlt/wallets/", {
    method: "GET",
    headers: { accept: "application/json", Authorization: "Bearer " + accessToken }
  });
  const rows = Array.isArray(wallets) ? wallets : Array.isArray(wallets?.results) ? wallets.results : null;
  if (!rows) throw new Error("bitpin_wallet_invalid_response");

  return {
    authenticated: true,
    api_base: base,
    wallet_count: rows.length,
    checked_at: new Date().toISOString()
  };
}
