import assert from "node:assert/strict";
import {
  normalizeTonWalletAddress,
  normalizeTonMemo,
  normalizeWalletLabel
} from "../src/ton-address.js";

function crc16(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}
function friendlyAddress(tag = 0x51, workchain = 0) {
  const bytes = new Uint8Array(36);
  bytes[0] = tag;
  bytes[1] = workchain & 0xff;
  for (let i = 0; i < 32; i += 1) bytes[i + 2] = i + 1;
  const checksum = crc16(bytes.subarray(0, 34));
  bytes[34] = checksum >> 8;
  bytes[35] = checksum & 0xff;
  return Buffer.from(bytes).toString("base64url");
}
const valid = friendlyAddress();
assert.equal(normalizeTonWalletAddress(valid), valid);
assert.equal(normalizeTonWalletAddress("0:" + "AB".repeat(32)), "0:" + "ab".repeat(32));
assert.throws(() => normalizeTonWalletAddress("EQnot-a-real-address"), /invalid_ton_wallet_address/);
assert.throws(() => normalizeTonWalletAddress(friendlyAddress(0x91)), /unsupported_ton_wallet_address/);
assert.throws(() => normalizeTonWalletAddress(friendlyAddress(0x51, 1)), /unsupported_ton_wallet_address/);
const corrupted = valid.slice(0, -1) + (valid.endsWith("A") ? "B" : "A");
assert.throws(() => normalizeTonWalletAddress(corrupted), /invalid_ton_wallet_checksum|invalid_ton_wallet_address/);
assert.equal(normalizeTonMemo(""), null);
assert.equal(normalizeTonMemo("  Invoice 42  "), "Invoice 42");
assert.throws(() => normalizeTonMemo("x".repeat(129)), /invalid_ton_wallet_memo/);
assert.throws(() => normalizeTonMemo("memo\nline"), /invalid_ton_wallet_memo/);
assert.equal(normalizeWalletLabel("  Treasury  "), "Treasury");
assert.equal(normalizeWalletLabel(""), null);
console.log("TON wallet address, network, checksum and optional memo checks passed.");
