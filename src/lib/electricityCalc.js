/**
 * Shared pure electricity calculation (safe for both server and client bundles).
 * All monetary amounts are integer paise.
 */
export const SPIKE_HIGH_UNITS_THRESHOLD = 2500;

export function calculateRoomElectricity({
  previousReading,
  currentReading,
  isMeterReset = false,
  resetBaseReading = 0,
  freeUnits = 0,
  ratePerUnitPaise = 900,
}) {
  const prev = Number(previousReading);
  const curr = Number(currentReading);
  const resetBase = Number(resetBaseReading || 0);

  if (!Number.isFinite(prev) || !Number.isFinite(curr) || prev < 0 || curr < 0) {
    const err = new Error("Meter readings must be valid non-negative numbers.");
    err.statusCode = 400;
    err.errorCode = "INVALID_READING";
    throw err;
  }

  let unitsConsumed = 0;
  let isSuspicious = false;
  let suspiciousReason = "";
  const isFirstReading = prev === 0;

  if (isMeterReset) {
    if (resetBase < prev) {
      isSuspicious = true;
      suspiciousReason = `Reset base reading (${resetBase}) is lower than previous reading (${prev}).`;
      unitsConsumed = curr;
    } else {
      unitsConsumed = resetBase - prev + curr;
    }
  } else if (curr < prev) {
    isSuspicious = true;
    suspiciousReason = `Current reading (${curr}) is lower than previous reading (${prev}). Flagged for Owner review.`;
    unitsConsumed = 0;
  } else {
    unitsConsumed = curr - prev;
  }

  if (!isSuspicious && unitsConsumed > SPIKE_HIGH_UNITS_THRESHOLD) {
    isSuspicious = true;
    suspiciousReason = `Unusually high consumption (${unitsConsumed} units, above ${SPIKE_HIGH_UNITS_THRESHOLD}-unit threshold). Please double-check meter digits.`;
  }

  const hasValidRate =
    ratePerUnitPaise !== null &&
    ratePerUnitPaise !== undefined &&
    Number.isFinite(Number(ratePerUnitPaise)) &&
    Number(ratePerUnitPaise) >= 0;

  const freeApplied = Math.min(unitsConsumed, Math.max(0, Number(freeUnits || 0)));
  const billableUnits = Math.max(0, unitsConsumed - freeApplied);
  const roundedRate = hasValidRate ? Math.round(Number(ratePerUnitPaise)) : null;
  const totalBillPaise = hasValidRate ? Math.round(billableUnits * roundedRate) : null;

  return {
    previousReading: prev,
    currentReading: curr,
    isFirstReading,
    isMeterReset: Boolean(isMeterReset),
    resetBaseReading: resetBase,
    unitsConsumed: Number(unitsConsumed.toFixed(2)),
    freeUnitsApplied: Number(freeApplied.toFixed(2)),
    billableUnits: Number(billableUnits.toFixed(2)),
    ratePerUnitPaise: roundedRate,
    rateMissing: !hasValidRate,
    totalBillPaise,
    isSuspicious,
    suspiciousReason,
  };
}
