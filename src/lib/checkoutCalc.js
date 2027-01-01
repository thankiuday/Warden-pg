/**
 * Shared pure checkout settlement calculator (safe for both server and client bundles).
 * All monetary amounts are integer paise.
 */
export function splitOpenSubscriptionDues(openSubs = []) {
  let outstandingRentPaise = 0;
  let electricityDuesPaise = 0;

  for (const sub of openSubs) {
    if (!sub || sub.status === "CLOSED") continue;
    const total = Number(sub.totalAmount || 0);
    const paid = Number(sub.paidAmount || 0);
    const out = Math.max(0, total - paid);
    if (out > 0) {
      const elecPart = Math.min(out, Math.max(0, Number(sub.electricityShare || 0)));
      electricityDuesPaise += elecPart;
      outstandingRentPaise += out - elecPart;
    }
  }

  return { outstandingRentPaise, electricityDuesPaise };
}

/**
 * Sum unpaid new-style AC room bill allocations for a given tenant.
 * Covers UNPAID and PENDING_VERIFICATION shares inside SENT/PARTIALLY_PAID readings.
 */
export function computeOpenAcBillDues(acReadings = [], tenantId = "") {
  const tid = String(tenantId || "");
  if (!tid) return 0;
  let total = 0;
  for (const reading of acReadings) {
    if (!reading || !["SENT", "PARTIALLY_PAID"].includes(reading.status)) continue;
    for (const alloc of reading.allocations || []) {
      if (String(alloc.tenantId) !== tid) continue;
      const st = alloc.status || "UNPAID";
      if (st === "UNPAID" || st === "PENDING_VERIFICATION") {
        total += Math.max(0, Number(alloc.amountPaise || 0));
      }
    }
  }
  return total;
}

export function calculateCheckoutSettlement({
  securityDepositPaise,
  advanceAdjustmentPaise = 0,
  outstandingRentPaise = 0,
  electricityDuesPaise = 0,
  damagesPaise = 0,
  noticePenaltyPaise = 0,
}) {
  const securityDeposit = Math.round(Number(securityDepositPaise || 0));
  const advanceAdjustment = Math.round(Number(advanceAdjustmentPaise || 0));
  const outstandingRent = Math.round(Number(outstandingRentPaise || 0));
  const electricityDues = Math.round(Number(electricityDuesPaise || 0));
  const damages = Math.round(Number(damagesPaise || 0));
  const noticePenalty = Math.round(Number(noticePenaltyPaise || 0));

  const netRefund =
    securityDeposit +
    advanceAdjustment -
    outstandingRent -
    electricityDues -
    damages -
    noticePenalty;

  return {
    securityDeposit,
    advanceAdjustment,
    outstandingRent,
    electricityDues,
    damages,
    noticePenalty,
    netRefund,
  };
}
