import {
  addIstDays,
  addMonthsClampedIst,
  daysInMonth,
  diffIstDaysInclusive,
  formatDateDDMMMYYYY,
  getIstCalendarParts,
  istDateToUtcEnd,
  istDateToUtcStart,
  parseIstDateString,
} from "./ist.js";
import { formatINR } from "./money.js";

/**
 * Compute initial billing period boundaries & pro-rata rent in integer paise.
 *
 * Policy rules:
 * - FIXED_FIRST: Billing resets on `fixedBillingDay` (1..28, default 1) each month.
 *   If joiningDate falls on fixedBillingDay, tenant pays full monthlyRent.
 *   If joiningDate falls on any other day, initial cycle runs from joiningDate through the
 *   day before the next fixedBillingDay, pro-rated over the actual number of days in that
 *   reference billing period using integer-paise half-up rounding:
 *   `proRataRent = Math.round((monthlyRentPaise * occupiedDays) / totalCycleDays)`.
 * - ROLLING_ANNIVERSARY: Cycle starts on joiningDate and ends the day before the next
 *   monthly anniversary (clamped to month length). Full monthlyRent applies.
 */
export function calculateInitialBillingCycle({
  joiningDate,
  monthlyRentPaise,
  billingCycleType = "ROLLING_ANNIVERSARY",
  fixedBillingDay = 1,
  graceDays = 0,
}) {
  const joinUtcStart = parseIstDateString(joiningDate);
  const joinParts = getIstCalendarParts(joinUtcStart);
  const clampedFixedDay = Math.min(Math.max(Number(fixedBillingDay || 1), 1), 28);
  const safeGraceDays = Math.min(Math.max(Number(graceDays || 0), 0), 15);

  if (billingCycleType === "ROLLING_ANNIVERSARY") {
    const nextAnchor = addMonthsClampedIst(joinUtcStart, 1, joinParts.day);
    const cycleEnd = addIstDays(nextAnchor, -1);
    const endParts = getIstCalendarParts(cycleEnd);
    const cycleEndEod = istDateToUtcEnd(endParts.year, endParts.month, endParts.day);
    const totalCycleDays = diffIstDaysInclusive(joinUtcStart, cycleEndEod);
    const dueBase = safeGraceDays > 0 ? addIstDays(joinUtcStart, safeGraceDays) : joinUtcStart;
    const dueParts = getIstCalendarParts(dueBase);
    return {
      billingMonth: joinParts.monthKey,
      cycleStart: joinUtcStart,
      cycleEnd: cycleEndEod,
      dueDate: istDateToUtcEnd(dueParts.year, dueParts.month, dueParts.day),
      baseRent: monthlyRentPaise,
      proRataDays: totalCycleDays,
      totalCycleDays,
      isProRata: false,
      proRataBreakdown: `Full rolling cycle (${formatDateDDMMMYYYY(joinUtcStart)} to ${formatDateDDMMMYYYY(cycleEndEod)}): ${formatINR(monthlyRentPaise)}`,
    };
  }

  // FIXED_FIRST
  let periodStart;
  let nextPeriodStart;

  if (joinParts.day >= clampedFixedDay) {
    periodStart = istDateToUtcStart(joinParts.year, joinParts.month, clampedFixedDay);
    nextPeriodStart = addMonthsClampedIst(periodStart, 1, clampedFixedDay);
  } else {
    periodStart = addMonthsClampedIst(
      istDateToUtcStart(joinParts.year, joinParts.month, clampedFixedDay),
      -1,
      clampedFixedDay
    );
    nextPeriodStart = istDateToUtcStart(joinParts.year, joinParts.month, clampedFixedDay);
  }

  const cycleEndDate = addIstDays(nextPeriodStart, -1);
  const endParts = getIstCalendarParts(cycleEndDate);
  const cycleEndEod = istDateToUtcEnd(endParts.year, endParts.month, endParts.day);

  const totalCycleDays = diffIstDaysInclusive(periodStart, cycleEndEod);
  const occupiedDays = diffIstDaysInclusive(joinUtcStart, cycleEndEod);

  const isProRata = joinParts.day !== clampedFixedDay;
  const baseRent = isProRata
    ? Math.round((monthlyRentPaise * occupiedDays) / totalCycleDays)
    : monthlyRentPaise;

  const dueAnchor = isProRata
    ? joinUtcStart
    : istDateToUtcStart(joinParts.year, joinParts.month, clampedFixedDay);
  const dueWithGrace = safeGraceDays > 0 ? addIstDays(dueAnchor, safeGraceDays) : dueAnchor;
  const dueDayParts = getIstCalendarParts(dueWithGrace);
  const dueDate = istDateToUtcEnd(dueDayParts.year, dueDayParts.month, dueDayParts.day);

  const breakdown = isProRata
    ? `Pro-rata for ${occupiedDays}/${totalCycleDays} days (${formatDateDDMMMYYYY(joinUtcStart)} – ${formatDateDDMMMYYYY(cycleEndEod)}) at ${formatINR(monthlyRentPaise)}/mo = ${formatINR(baseRent)}`
    : `Full cycle (${formatDateDDMMMYYYY(joinUtcStart)} – ${formatDateDDMMMYYYY(cycleEndEod)}): ${formatINR(baseRent)}`;

  return {
    billingMonth: joinParts.monthKey,
    cycleStart: joinUtcStart,
    cycleEnd: cycleEndEod,
    dueDate,
    baseRent,
    proRataDays: occupiedDays,
    totalCycleDays,
    isProRata,
    proRataBreakdown: breakdown,
  };
}

/**
 * Compute subsequent renewal cycle starting the day after previousCycleEnd.
 */
export function calculateNextBillingCycle({
  previousCycleEnd,
  monthlyRentPaise,
  billingCycleType = "ROLLING_ANNIVERSARY",
  fixedBillingDay = 1,
  anniversaryDay = 1,
  graceDays = 0,
}) {
  const nextStart = addIstDays(previousCycleEnd, 1);
  const startParts = getIstCalendarParts(nextStart);
  const safeGraceDays = Math.min(Math.max(Number(graceDays || 0), 0), 15);

  const anchorDay =
    billingCycleType === "ROLLING_ANNIVERSARY"
      ? anniversaryDay
      : Math.min(Math.max(Number(fixedBillingDay || 1), 1), 28);

  const followingStart = addMonthsClampedIst(nextStart, 1, anchorDay);
  const nextEndDay = addIstDays(followingStart, -1);
  const endParts = getIstCalendarParts(nextEndDay);
  const cycleEnd = istDateToUtcEnd(endParts.year, endParts.month, endParts.day);
  const totalCycleDays = diffIstDaysInclusive(nextStart, cycleEnd);
  const dueWithGrace = safeGraceDays > 0 ? addIstDays(nextStart, safeGraceDays) : nextStart;
  const dueParts = getIstCalendarParts(dueWithGrace);

  return {
    billingMonth: startParts.monthKey,
    cycleStart: nextStart,
    cycleEnd,
    dueDate: istDateToUtcEnd(dueParts.year, dueParts.month, dueParts.day),
    baseRent: monthlyRentPaise,
    proRataDays: totalCycleDays,
    totalCycleDays,
    isProRata: false,
    proRataBreakdown: `Monthly rent (${formatDateDDMMMYYYY(nextStart)} – ${formatDateDDMMMYYYY(cycleEnd)}): ${formatINR(monthlyRentPaise)}`,
  };
}

/**
 * Calculate outstanding balance on a subscription (never negative).
 */
export function getOutstandingPaise(subscription) {
  const total = Number(subscription?.totalAmount || 0);
  const paid = Number(subscription?.paidAmount || 0);
  return Math.max(0, total - paid);
}

/**
 * Recompute totalAmount and status for a subscription based on current IST time.
 * Keeps subscription financial status cleanly separated from pending claims.
 */
export function evaluateSubscriptionStatus(subscription, now = new Date(), reminderDaysBefore = 3) {
  const total =
    Number(subscription.baseRent || 0) +
    Number(subscription.electricityShare || 0) +
    Number(subscription.previousArrears || 0) +
    Number(subscription.adjustments || 0);

  const paid = Number(subscription.paidAmount || 0);
  const outstanding = Math.max(0, total - paid);

  if (outstanding <= 0) {
    return { totalAmount: Math.max(0, total), outstanding: 0, status: "CLOSED" };
  }

  const nowDay = getIstCalendarParts(now);
  const nowStart = istDateToUtcStart(nowDay.year, nowDay.month, nowDay.day);
  const dueParts = getIstCalendarParts(subscription.dueDate);
  const dueEnd = istDateToUtcEnd(dueParts.year, dueParts.month, dueParts.day);
  const cycleEndParts = getIstCalendarParts(subscription.cycleEnd);
  const cycleEndStart = istDateToUtcStart(
    cycleEndParts.year,
    cycleEndParts.month,
    cycleEndParts.day
  );

  // Overdue if current IST day is past dueDate AND cycle has started/due
  if (nowStart.getTime() > dueEnd.getTime()) {
    return { totalAmount: Math.max(0, total), outstanding, status: "OVERDUE" };
  }

  const daysUntilCycleEnd = diffIstDaysInclusive(nowStart, cycleEndStart) - 1;
  if (daysUntilCycleEnd <= reminderDaysBefore && daysUntilCycleEnd >= 0) {
    return { totalAmount: Math.max(0, total), outstanding, status: "EXPIRING_SOON" };
  }

  return { totalAmount: Math.max(0, total), outstanding, status: "ACTIVE" };
}

/**
 * Human-friendly payment status label for a rent billing cycle.
 * Replaces confusing raw DB statuses ("ACTIVE" = unpaid, "CLOSED" = paid) in UI & Excel.
 */
export function getDisplayRentStatus(subscription, { hasPendingClaim = false, now = new Date() } = {}) {
  const total = Number(subscription?.totalAmount || 0);
  const paid = Number(subscription?.paidAmount || 0);
  const outstanding = Math.max(0, total - paid);

  if (subscription?.status === "CLOSED" || outstanding <= 0) {
    return "PAID";
  }
  if (hasPendingClaim) {
    return "PENDING_PROOF";
  }
  if (paid > 0 && outstanding > 0) {
    return "PARTIAL";
  }
  if (subscription?.status === "OVERDUE") {
    return "OVERDUE";
  }
  if (subscription?.dueDate) {
    const nowDay = getIstCalendarParts(now);
    const nowStart = istDateToUtcStart(nowDay.year, nowDay.month, nowDay.day);
    const dueParts = getIstCalendarParts(subscription.dueDate);
    const dueEnd = istDateToUtcEnd(dueParts.year, dueParts.month, dueParts.day);
    if (nowStart.getTime() > dueEnd.getTime()) {
      return "OVERDUE";
    }
  }
  return "DUE";
}

/**
 * Calculate mid-cycle rent difference when a tenant shifts rooms.
 * Positive means tenant owes extra for remaining days; negative means credit adjustment.
 */
export function calculateRoomShiftRentDifference({
  oldMonthlyRentPaise,
  newMonthlyRentPaise,
  effectiveDate,
  cycleEnd,
  totalCycleDays,
}) {
  const effStart = parseIstDateString(effectiveDate);
  const endParts = getIstCalendarParts(cycleEnd);
  const endEod = istDateToUtcEnd(endParts.year, endParts.month, endParts.day);

  if (effStart.getTime() > endEod.getTime()) return 0;
  const remainingDays = diffIstDaysInclusive(effStart, endEod);
  const safeTotalDays = Math.max(1, Number(totalCycleDays || daysInMonth(endParts.year, endParts.month)));
  const monthlyDiff = Number(newMonthlyRentPaise) - Number(oldMonthlyRentPaise);
  return Math.round((monthlyDiff * remainingDays) / safeTotalDays);
}
