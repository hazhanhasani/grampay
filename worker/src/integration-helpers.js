export function isValidTelegramBotToken(value) {
  return /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(String(value || ""));
}

export function classifyTonRpcFailure(code) {
  if (code === "ton_rpc_not_configured") return "not_configured";
  if (code === "ton_rpc_auth_failed") return "authentication_failed";
  if (code === "ton_rpc_rate_limited") return "rate_limited";
  if (code === "ton_rpc_network_forbidden") return "network_forbidden";
  return "unreachable";
}

export function classifyFetchFailure(error) {
  const name = String(error?.name || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  const causeCode = String(error?.cause?.code || "").toUpperCase();

  if (name === "timeouterror" || causeCode.includes("TIMEOUT") || message.includes("timed out")) return "timeout";
  if (message.includes("redirect")) return "redirect_blocked";
  if (message.includes("abortsig") && message.includes("timeout")) return "timeout_api_unsupported";
  if (name === "aborterror") return "aborted";
  if (["ENOTFOUND", "EAI_AGAIN", "EAI_FAIL", "ENODATA"].includes(causeCode)) return "dns_failure";
  if (causeCode.includes("CERT") || message.includes("tls") || message.includes("certificate")) return "tls_failure";
  if (["ECONNRESET", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH"].includes(causeCode)) return "connection_failure";
  return "fetch_failed";
}

export function classifyBitpinPrivateFailure(code) {
  const value = String(code || "");
  if (value === "bitpin_credentials_missing") return "credentials_missing";
  if (/http_(401|403|406)/.test(value)) return "authentication_failed";
  if (/http_429/.test(value)) return "rate_limited";
  return "unreachable";
}
