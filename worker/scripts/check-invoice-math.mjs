import assert from "node:assert/strict";
import { calculateGramNano, parseDecimalScaled } from "../src/invoice-math.js";

// Bitpin's IRT quote is Toman. Prices are stored as micro-Toman (10^6).
assert.equal(parseDecimalScaled("225928", 6, true), 225_928_000_000n);
assert.equal(parseDecimalScaled("225928.123456", 6, true), 225_928_123_456n);
assert.equal(parseDecimalScaled("225928.1234561", 6, true), 225_928_123_457n);

// 1,000,000 Toman at 225,928 Toman/GRAM must yield about 4.426 GRAM,
// not 44.26 GRAM. Result is stored as nano-GRAM (10^9).
assert.equal(calculateGramNano(1_000_000n, 225_928_000_000n), 4_426_188_874n);

// 100,000 Toman at a 231,300.23 Toman/GRAM locked price.
assert.equal(calculateGramNano(100_000n, 231_300_230_000n), 432_338_523n);

assert.throws(() => calculateGramNano(0n, 1n), /invalid_net_amount_toman/);
assert.throws(() => calculateGramNano(1n, 0n), /invalid_locked_price_toman_micro/);
assert.throws(() => parseDecimalScaled("not-a-price", 6), /invalid_market_price/);

console.log("GRAM PAY Toman-to-GRAM integer math checks passed.");
