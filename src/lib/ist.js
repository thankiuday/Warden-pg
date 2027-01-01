/**
 * Deterministic Asia/Kolkata (IST = UTC+05:30) date & calendar utilities.
 * India does not observe DST, so fixed +330 minute offset ensures identical behavior
 * regardless of server or browser local timezone.
 */

export const IST_TIMEZONE = "Asia/Kolkata";
export const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function daysInMonth(year, month1to12) {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

export function getIstCalendarParts(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid date provided to getIstCalendarParts: ${input}`);
  }
  const shifted = new Date(d.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    monthKey: `${year}-${mm}`,
    dateKey: `${year}-${mm}-${dd}`,
    daysInMonth: daysInMonth(year, month),
  };
}

export function istDateToUtcStart(year, month1to12, day) {
  return new Date(Date.UTC(year, month1to12 - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS);
}

export function istDateToUtcEnd(year, month1to12, day) {
  return new Date(Date.UTC(year, month1to12 - 1, day, 23, 59, 59, 999) - IST_OFFSET_MS);
}

/**
 * Parse a YYYY-MM-DD string as IST 00:00:00.000
 */
export function parseIstDateString(dateStr) {
  if (dateStr instanceof Date) {
    const p = getIstCalendarParts(dateStr);
    return istDateToUtcStart(p.year, p.month, p.day);
  }
  if (typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return istDateToUtcStart(y, m, d);
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid IST date input: ${dateStr}`);
  }
  const p = getIstCalendarParts(parsed);
  return istDateToUtcStart(p.year, p.month, p.day);
}

/**
 * Integer IST calendar day index (days since 1970-01-01 in IST).
 */
export function toIstDayNumber(date) {
  const d = date instanceof Date ? date : new Date(date);
  return Math.floor((d.getTime() + IST_OFFSET_MS) / DAY_MS);
}

export function diffIstDaysInclusive(startDate, endDate) {
  return toIstDayNumber(endDate) - toIstDayNumber(startDate) + 1;
}

export function addIstDays(date, days) {
  const p = getIstCalendarParts(date);
  const utc = new Date(Date.UTC(p.year, p.month - 1, p.day + days, 0, 0, 0, 0) - IST_OFFSET_MS);
  return utc;
}

export function addMonthsClampedIst(date, months, anchorDay) {
  const p = getIstCalendarParts(date);
  const targetDay = anchorDay ?? p.day;
  const zeroBasedMonth = p.month - 1 + months;
  const targetYear = p.year + Math.floor(zeroBasedMonth / 12);
  const targetMonthZero = ((zeroBasedMonth % 12) + 12) % 12;
  const targetMonth = targetMonthZero + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  const clampedDay = Math.min(targetDay, maxDay);
  return istDateToUtcStart(targetYear, targetMonth, clampedDay);
}

/**
 * Format date strictly as DD MMM YYYY in IST (e.g. 18 Dec 2026).
 */
export function formatDateDDMMMYYYY(input) {
  if (!input) return "—";
  const p = getIstCalendarParts(input);
  return `${String(p.day).padStart(2, "0")} ${MONTHS_SHORT[p.month - 1]} ${p.year}`;
}

/**
 * Format date and time in IST (e.g. 18 Dec 2026, 10:25 AM IST).
 */
export function formatDateTimeIST(input) {
  if (!input) return "—";
  const p = getIstCalendarParts(input);
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const ampm = p.hour >= 12 ? "PM" : "AM";
  const mm = String(p.minute).padStart(2, "0");
  return `${String(p.day).padStart(2, "0")} ${MONTHS_SHORT[p.month - 1]} ${p.year}, ${hour12}:${mm} ${ampm} IST`;
}

export function getMonthKey(input = new Date()) {
  return getIstCalendarParts(input).monthKey;
}

export function isLastDayOfMonthIst(input = new Date()) {
  const p = getIstCalendarParts(input);
  return p.day === p.daysInMonth;
}

/**
 * Format a YYYY-MM or (periodStart, periodEnd) range into a readable label,
 * e.g. "Jan 2027" or "Jan–Feb 2027" or "Dec 2026–Jan 2027".
 */
export function formatBillingPeriodLabel(periodStart, periodEnd = periodStart) {
  if (!periodStart || !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodStart)) return String(periodStart || "");
  const [sy, sm] = periodStart.split("-").map(Number);
  const startMonth = MONTHS_SHORT[sm - 1];
  if (!periodEnd || periodEnd === periodStart || !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodEnd)) {
    return `${startMonth} ${sy}`;
  }
  const [ey, em] = periodEnd.split("-").map(Number);
  const endMonth = MONTHS_SHORT[em - 1];
  if (sy === ey) return `${startMonth}–${endMonth} ${sy}`;
  return `${startMonth} ${sy}–${endMonth} ${ey}`;
}

/**
 * Compute default utility billing period for a building cycle ("BI_MONTHLY" | "MONTHLY").
 */
export function getDefaultUtilityPeriod(cycle = "BI_MONTHLY", refDate = new Date()) {
  const p = getIstCalendarParts(refDate);
  if (cycle === "MONTHLY") {
    const mk = p.monthKey;
    return {
      periodStart: mk,
      periodEnd: mk,
      periodLabel: formatBillingPeriodLabel(mk, mk),
    };
  }
  // Bi-monthly: Jan-Feb, Mar-Apr, May-Jun, Jul-Aug, Sep-Oct, Nov-Dec
  const startMonth = p.month % 2 === 1 ? p.month : p.month - 1;
  const endMonth = startMonth + 1;
  const periodStart = `${p.year}-${String(startMonth).padStart(2, "0")}`;
  const periodEnd = `${p.year}-${String(endMonth).padStart(2, "0")}`;
  return {
    periodStart,
    periodEnd,
    periodLabel: formatBillingPeriodLabel(periodStart, periodEnd),
  };
}
