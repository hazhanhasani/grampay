import { calculateGramNano } from "./invoice-math.js";

const NANO = 1_000_000_000n;
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

export function parseGramAmountToNano(value) {
  const raw = String(value ?? "0").trim() || "0";
  const match = raw.match(/^(\d+)(?:\.(\d{1,9}))?$/);
  if (!match) throw new Error("invalid_gram_amount");
  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] || "").padEnd(9, "0") || "0");
  const result = whole * NANO + fraction;
  if (result > MAX_SAFE) throw new Error("gram_amount_out_of_range");
  return result;
}

export function buildInvoiceGramBreakdown(amountToman, serviceFeeToman, referencePriceMicro, lockedPriceMicro, netGramNano) {
  const amount = BigInt(amountToman);
  const serviceFee = BigInt(serviceFeeToman);
  const referencePrice = BigInt(referencePriceMicro);
  const lockedPrice = BigInt(lockedPriceMicro);
  const net = BigInt(netGramNano);
  if (amount <= 0n || serviceFee < 0n || serviceFee >= amount || referencePrice <= 0n || lockedPrice < referencePrice || net <= 0n) {
    throw new Error("invalid_invoice_gram_breakdown");
  }
  const grossAtReference = calculateGramNano(amount, referencePrice);
  const grossAtLocked = calculateGramNano(amount, lockedPrice);
  const expectedNet = calculateGramNano(amount - serviceFee, lockedPrice);
  if (expectedNet !== net || grossAtReference < grossAtLocked || grossAtLocked < net) {
    throw new Error("invoice_gram_breakdown_mismatch");
  }
  return {
    grossGramNano: grossAtReference,
    serviceFeeGramNano: grossAtLocked - net,
    spreadFeeGramNano: grossAtReference - grossAtLocked,
    netGramNano: net
  };
}

export function buildPayoutBreakdown(availableGramNano, fees = {}) {
  const available = BigInt(availableGramNano);
  const exchange = BigInt(fees.exchangeFeeGramNano || 0);
  const withdrawal = BigInt(fees.withdrawalFeeGramNano || 0);
  const network = BigInt(fees.networkFeeGramNano || 0);
  const fiatPayment = BigInt(fees.fiatPaymentFeeGramNano || 0);
  const other = BigInt(fees.otherFeeGramNano || 0);
  if (available <= 0n || [exchange, withdrawal, network, fiatPayment, other].some(value => value < 0n)) {
    throw new Error("invalid_payout_amount");
  }
  const totalFees = exchange + withdrawal + network + fiatPayment + other;
  const netPayout = available - totalFees;
  if (netPayout <= 0n) throw new Error("payout_fees_exceed_merchant_balance");
  return {
    availableGramNano: available,
    exchangeFeeGramNano: exchange,
    withdrawalFeeGramNano: withdrawal,
    networkFeeGramNano: network,
    fiatPaymentFeeGramNano: fiatPayment,
    otherFeeGramNano: other,
    totalFeesGramNano: totalFees,
    netPayoutGramNano: netPayout
  };
}
