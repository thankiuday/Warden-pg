/**
 * Centralized monetary utilities.
 * ALL persisted currency amounts across database collections and financial calculations
 * are stored as integer paise (1 INR = 100 paise) to prevent floating-point drift.
 */

export function rupeesToPaise(rupees) {
  if (rupees === null || rupees === undefined || rupees === "") return 0;
  const num = Number(rupees);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary value: ${rupees}`);
  }
  return Math.round(num * 100);
}

export function paiseToRupees(paise) {
  const n = Number(paise || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n) / 100;
}

export function assertIntegerPaise(value, fieldName = "amount") {
  if (!Number.isInteger(value)) {
    throw new Error(`${fieldName} must be an integer in paise`);
  }
  return value;
}

/**
 * Format integer paise using Indian numbering system (en-IN), e.g., ₹1,25,000 or ₹1,250.50
 */
export function formatINR(paise, { showZeroDecimals = false } = {}) {
  const safePaise = Math.round(Number(paise || 0));
  const isNegative = safePaise < 0;
  const absPaise = Math.abs(safePaise);
  const rupees = absPaise / 100;
  const hasFraction = absPaise % 100 !== 0;

  const formatted = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasFraction || showZeroDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rupees);

  return isNegative ? `-${formatted}` : formatted;
}
