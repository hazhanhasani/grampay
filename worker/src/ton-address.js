const RAW_TON_ADDRESS = /^0:[0-9a-fA-F]{64}$/;
const FRIENDLY_TON_ADDRESS = /^[A-Za-z0-9_-]{48}$/;

function crc16Xmodem(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

export function normalizeTonWalletAddress(value) {
  const address = String(value || "").trim();
  if (RAW_TON_ADDRESS.test(address)) return address.toLowerCase();
  if (!FRIENDLY_TON_ADDRESS.test(address)) throw new Error("invalid_ton_wallet_address");
  let decoded;
  try {
    const base64 = address.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64);
    decoded = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    throw new Error("invalid_ton_wallet_address");
  }
  if (decoded.length !== 36) throw new Error("invalid_ton_wallet_address");
  const tag = decoded[0] & 0x7f;
  if ((tag !== 0x11 && tag !== 0x51) || (decoded[0] & 0x80) !== 0 || decoded[1] !== 0) {
    throw new Error("unsupported_ton_wallet_address");
  }
  const expected = crc16Xmodem(decoded.subarray(0, 34));
  const actual = (decoded[34] << 8) | decoded[35];
  if (expected !== actual) throw new Error("invalid_ton_wallet_checksum");
  return address;
}

export function normalizeTonMemo(value) {
  const memo = String(value ?? "").trim();
  if (!memo) return null;
  if (memo.length > 128 || /[\u0000-\u001f\u007f]/.test(memo)) {
    throw new Error("invalid_ton_wallet_memo");
  }
  return memo;
}

export function normalizeWalletLabel(value) {
  const label = String(value ?? "").trim();
  if (!label) return null;
  if (label.length > 50 || /[\u0000-\u001f\u007f]/.test(label)) {
    throw new Error("invalid_ton_wallet_label");
  }
  return label;
}
