import { classifyFetchFailure } from "./integration-helpers.js";
const TONCENTER_HOST = "toncenter.com";
export const DEFAULT_TON_RPC_URL = "https://toncenter.com/api/v2";

export function tonCenterMasterchainUrl(value) {
  let parsed;
  try { parsed = new URL(String(value || DEFAULT_TON_RPC_URL).trim()); }
  catch { throw new Error("ton_rpc_invalid_url"); }

  if (parsed.protocol !== "https:" ||
      parsed.hostname.toLowerCase() !== TONCENTER_HOST ||
      parsed.username || parsed.password ||
      (parsed.port && parsed.port !== "443") ||
      parsed.search || parsed.hash) {
    throw new Error("ton_rpc_unsupported_endpoint");
  }

  let path = parsed.pathname.replace(/\/+$/, "");
  if (!path || path === "/") path = "/api/v2";
  if (path === "/api/v2") path += "/getMasterchainInfo";
  else if (path !== "/api/v2/getMasterchainInfo") throw new Error("ton_rpc_unsupported_endpoint");
  return parsed.origin + path;
}

export async function testTonRpcConnection(env) {
  const configuredUrl = String(env.TON_RPC_URL || DEFAULT_TON_RPC_URL).trim();
  const endpoint = tonCenterMasterchainUrl(configuredUrl);
  const headers = { accept: "application/json", "content-type": "application/json" };
  const apiKey = String(env.TON_RPC_API_KEY || "").trim();
  if (apiKey) headers["X-API-Key"] = apiKey;

  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: "{}",
      redirect: "error",
      signal: AbortSignal.timeout(8000)
    });
  } catch (error) {
    const reason = classifyFetchFailure(error);
    console.warn("GRAM_PAY_TON_RPC_FETCH_FAILURE", new URL(endpoint).hostname, reason);
    throw new Error("ton_rpc_network_unavailable:" + reason);
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) throw new Error("ton_rpc_auth_failed");
    if (response.status === 403) throw new Error("ton_rpc_network_forbidden");
    if (response.status === 429) throw new Error("ton_rpc_rate_limited");
    throw new Error("ton_rpc_http_" + response.status);
  }

  const blockSeqno = Number(payload?.result?.last?.seqno);
  if (payload?.ok !== true || !Number.isSafeInteger(blockSeqno) || blockSeqno < 0) {
    throw new Error("ton_rpc_invalid_response");
  }

  return {
    rpc_provider: "TON Center API v2",
    network: "mainnet",
    block_seqno: blockSeqno,
    checked_at: new Date().toISOString()
  };
}
