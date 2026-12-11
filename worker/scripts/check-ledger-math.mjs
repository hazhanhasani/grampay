import assert from "node:assert/strict";
import { calculateGramNano } from "../src/invoice-math.js";
import { buildInvoiceGramBreakdown, buildPayoutBreakdown, parseGramAmountToNano } from "../src/ledger-math.js";

assert.equal(parseGramAmountToNano("0"), 0n);
assert.equal(parseGramAmountToNano("0.000000001"), 1n);
assert.equal(parseGramAmountToNano("1.25"), 1_250_000_000n);
assert.equal(parseGramAmountToNano("12.000000009"), 12_000_000_009n);
assert.throws(() => parseGramAmountToNano("-1"), /invalid_gram_amount/);
assert.throws(() => parseGramAmountToNano("1.0000000001"), /invalid_gram_amount/);
assert.throws(() => parseGramAmountToNano("1e-8"), /invalid_gram_amount/);
assert.throws(() => parseGramAmountToNano("9007199.254740992"), /gram_amount_out_of_range/);

const amount = 1_000_000n;
const serviceFeeToman = 10_000n;
const referencePriceMicro = 225_928_000_000n;
const lockedPriceMicro = 229_316_920_000n;
const netGram = calculateGramNano(amount - serviceFeeToman, lockedPriceMicro);
const invoice = buildInvoiceGramBreakdown(amount, serviceFeeToman, referencePriceMicro, lockedPriceMicro, netGram);
assert.equal(invoice.grossGramNano, calculateGramNano(amount, referencePriceMicro));
assert.equal(invoice.serviceFeeGramNano + invoice.spreadFeeGramNano + invoice.netGramNano, invoice.grossGramNano);
assert.equal(invoice.serviceFeeGramNano, calculateGramNano(amount, lockedPriceMicro) - netGram);
assert.equal(invoice.spreadFeeGramNano, calculateGramNano(amount, referencePriceMicro) - calculateGramNano(amount, lockedPriceMicro));

const payout = buildPayoutBreakdown(10_000_000_000n, {
  exchangeFeeGramNano: 100_000_000n,
  withdrawalFeeGramNano: 200_000_000n,
  networkFeeGramNano: 50_000_000n,
  fiatPaymentFeeGramNano: 10_000_000n,
  otherFeeGramNano: 25_000_000n
});
assert.equal(payout.totalFeesGramNano, 385_000_000n);
assert.equal(payout.netPayoutGramNano, 9_615_000_000n);
assert.equal(payout.availableGramNano, payout.netPayoutGramNano + payout.totalFeesGramNano);
assert.throws(() => buildPayoutBreakdown(100n, { exchangeFeeGramNano: 100n }), /payout_fees_exceed_merchant_balance/);
assert.throws(() => buildPayoutBreakdown(0n, {}), /invalid_payout_amount/);

console.log("GRAM PAY nano-GRAM accounting and payout fee checks passed.");
