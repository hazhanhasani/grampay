export function parseDecimalScaled(value, scale, roundUp = false) {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^(\\d+)(?:\\.(\\d+))?$/);
  if (!match) throw new Error("invalid_market_price");
  if (!Number.isInteger(scale) || scale < 0 || scale > 18) throw new Error("invalid_price_scale");
  const factor = 10n ** BigInt(scale);
  const fractionRaw = match[2] || "";
  const fraction = fractionRaw.slice(0, scale).padEnd(scale, "0");
  const scaled = BigInt(match[1]) * factor + BigInt(fraction || "0");
  const discarded = fractionRaw.slice(scale);
  return roundUp && /[1-9]/.test(discarded) ? scaled + 1n : scaled;
}

export function calculateGramNano(netAmountToman, lockedPriceTomanMicro) {
  const amount = BigInt(netAmountToman);
  const price = BigInt(lockedPriceTomanMicro);
  if (amount <= 0n) throw new Error("invalid_net_amount_toman");
  if (price <= 0n) throw new Error("invalid_locked_price_toman_micro");
  return (amount * 1_000_000_000_000_000n) / price;
}
