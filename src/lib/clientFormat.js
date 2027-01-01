const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const IST_OFFSET_MS = 330 * 60 * 1000;

const INR_FORMATTER_0 = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const INR_FORMATTER_2 = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(paise, { showZeroDecimals = false } = {}) {
  const safePaise = Math.round(Number(paise || 0));
  const isNegative = safePaise < 0;
  const absPaise = Math.abs(safePaise);
  const rupees = absPaise / 100;
  const hasFraction = absPaise % 100 !== 0;

  const formatted = (hasFraction || showZeroDecimals ? INR_FORMATTER_2 : INR_FORMATTER_0).format(
    rupees
  );

  return isNegative ? `-${formatted}` : formatted;
}

export function formatDateDDMMMYYYY(input) {
  if (!input) return "—";
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return "—";
  const shifted = new Date(d.getTime() + IST_OFFSET_MS);
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  const month = MONTHS_SHORT[shifted.getUTCMonth()];
  const year = shifted.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export function formatDateTimeIST(input) {
  if (!input) return "—";
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return "—";
  const shifted = new Date(d.getTime() + IST_OFFSET_MS);
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  const month = MONTHS_SHORT[shifted.getUTCMonth()];
  const year = shifted.getUTCFullYear();
  const h = shifted.getUTCHours();
  const m = String(shifted.getUTCMinutes()).padStart(2, "0");
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const ampm = h >= 12 ? "PM" : "AM";
  return `${day} ${month} ${year}, ${h12}:${m} ${ampm} IST`;
}

export function getTodayIstInputValue() {
  const shifted = new Date(Date.now() + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthIst() {
  const shifted = new Date(Date.now() + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function formatRemainingTime(scheduledPurgeAt) {
  if (!scheduledPurgeAt) return "—";
  const targetMs = new Date(scheduledPurgeAt).getTime();
  if (Number.isNaN(targetMs)) return "—";
  const diffMs = targetMs - Date.now();
  if (diffMs <= 0) return "Pending auto-delete";

  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${Math.max(1, minutes)}m left`;
}

export function formatFloorLabel(floor) {
  const f = Number(floor || 0);
  if (f === 0) return "Ground Floor";
  const mod100 = f % 100;
  const mod10 = f % 10;
  let suffix = "th";
  if (mod100 < 11 || mod100 > 13) {
    if (mod10 === 1) suffix = "st";
    else if (mod10 === 2) suffix = "nd";
    else if (mod10 === 3) suffix = "rd";
  }
  return `${f}${suffix} Floor`;
}

export function suggestBuildingCode(name) {
  const words = String(name || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "";
  if (words.length === 1) return words[0].slice(0, 4);
  return words.map((w) => w[0]).join("").slice(0, 6);
}
