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
