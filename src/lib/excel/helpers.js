import mongoose from "mongoose";
import { AppError } from "../apiResponse.js";
import { diffIstDaysInclusive, formatDateDDMMMYYYY, getIstCalendarParts, istDateToUtcEnd, istDateToUtcStart } from "../ist.js";

export const CURRENCY_FMT = '"₹"#,##0.00';
export const PCT_FMT = "0.0%";
export const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MAX_EXPORT_ROWS = 25000;

export const TAB_COLORS = {
  SUMMARY: "FF4F46E5", // Indigo
  ACTION: "FFE11D48", // Rose (Who Owes Money)
  TENANTS: "FF2563EB", // Blue
  ELECTRICITY: "FFD97706", // Amber
  EXPENSES: "FFDC2626", // Red
  OPS: "FF0D9488", // Teal
  COMBINED: "FF334155", // Slate
};

export const EXPORT_DATASETS = [
  "master",
  "combined_flat",
  "tenants",
  "building_electricity",
  "rent",
  "ac_bills",
  "expenses",
  "operations",
];

export function sanitizeSpreadsheetCell(value) {
  if (typeof value === "number" || typeof value === "boolean" || value === null || value === undefined) {
    return value;
  }
  const str = String(value);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

export function sumFormula(col, startRow, endRow, rowCount) {
  return rowCount > 0 ? { formula: `SUM(${col}${startRow}:${col}${endRow})` } : 0;
}

export function subtotalFormula(col, startRow, endRow, rowCount) {
  return rowCount > 0 ? { formula: `SUBTOTAL(9,${col}${startRow}:${col}${endRow})` } : 0;
}

export function sumIfFormula(criteriaCol, criteria, sumCol, startRow, endRow, rowCount) {
  if (rowCount <= 0) return 0;
  return { formula: `SUMIF(${criteriaCol}${startRow}:${criteriaCol}${endRow},"${criteria}",${sumCol}${startRow}:${sumCol}${endRow})` };
}

/**
 * Style ONLY columns 1..colCount (prevents stretched blue strips into empty columns I-O).
 */
export function styleHeaderRow(row, fillArgb = "FF4F46E5", colCount = null) {
  const limit = colCount || row.cellCount || 1;
  row.height = 28;
  for (let c = 1; c <= limit; c += 1) {
    const cell = row.getCell(c);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillArgb } };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true, indent: 0 };
  }
}

export function styleSubHeaderRow(row, colCount = null) {
  const limit = colCount || row.cellCount || 1;
  row.height = 22;
  for (let c = 1; c <= limit; c += 1) {
    const cell = row.getCell(c);
    cell.font = { bold: true, color: { argb: "FF1E293B" }, size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    cell.alignment = { vertical: "middle", horizontal: "left", indent: 0 };
  }
}

export function styleTotalRow(row, colCount = null) {
  const limit = colCount || row.cellCount || 1;
  row.height = 24;
  for (let c = 1; c <= limit; c += 1) {
    const cell = row.getCell(c);
    cell.font = { bold: true, color: { argb: "FF0F172A" }, size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    cell.border = {
      top: { style: "thin", color: { argb: "FF94A3B8" } },
      bottom: { style: "double", color: { argb: "FF475569" } },
    };
  }
}

export function applyStatusBadge(cell, status) {
  const s = String(status || "").toUpperCase();
  if (["PAID", "APPROVED", "CLOSED", "HEALTHY", "GOOD", "RESOLVED", "CONVERTED", "HELD"].includes(s)) {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCFCE7" } };
    cell.font = { bold: true, size: 9, color: { argb: "FF166534" } };
  } else if (["PENDING_VERIFICATION", "PENDING_PROOF", "SENT"].includes(s)) {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBEAFE" } };
    cell.font = { bold: true, size: 9, color: { argb: "FF1E40AF" } };
  } else if (["PENDING", "PENDING_APPROVAL", "PARTIALLY_PAID", "PARTIAL", "DUE", "NEEDS ATTENTION", "FOLLOW_UP"].includes(s)) {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
    cell.font = { bold: true, size: 9, color: { argb: "FF92400E" } };
  } else if (["UNPAID", "OVERDUE", "REJECTED", "FLAGGED", "CRITICAL", "DAMAGED", "MISSING"].includes(s)) {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } };
    cell.font = { bold: true, size: 9, color: { argb: "FF991B1B" } };
  }
  cell.alignment = { vertical: "middle", horizontal: "center" };
}

export function makeHyperlinkCell(label, url) {
  if (!url || url === "—") return "—";
  return { text: label, hyperlink: url };
}

export function addBanner(sheet, title, subtitle, kpiPairs = [], mergeCols = 8) {
  const endCol = Math.max(2, mergeCols);
  sheet.addRow([title]);
  sheet.mergeCells(1, 1, 1, endCol);
  sheet.getCell(1, 1).font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  sheet.getRow(1).height = 26;

  sheet.addRow([subtitle]);
  sheet.mergeCells(2, 1, 2, endCol);
  sheet.getCell(2, 1).font = { italic: true, size: 10, color: { argb: "FF64748B" } };
  sheet.getRow(2).height = 20;

  if (kpiPairs.length > 0) {
    const lr = sheet.addRow(kpiPairs.map((k) => k.label));
    const vr = sheet.addRow(kpiPairs.map((k) => k.value));
    lr.height = 18;
    vr.height = 22;
    kpiPairs.forEach((k, idx) => {
      const lc = lr.getCell(idx + 1);
      const vc = vr.getCell(idx + 1);
      lc.font = { bold: true, size: 9, color: { argb: "FF64748B" } };
      lc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      vc.font = { bold: true, size: 11, color: { argb: "FF0F172A" } };
      vc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      if (k.currency) vc.numFmt = CURRENCY_FMT;
    });
  }
  sheet.addRow([]);
}

export function freezeAndFilter(sheet, headerRowNumber, lastDataRow, colCount) {
  sheet.views = [{ state: "frozen", ySplit: headerRowNumber }];
  if (lastDataRow >= headerRowNumber) {
    sheet.autoFilter = {
      from: { row: headerRowNumber, column: 1 },
      to: { row: Math.max(headerRowNumber, lastDataRow), column: colCount },
    };
  }
}

export function safeDate(value) {
  return value ? formatDateDDMMMYYYY(value) : "—";
}

export function computeTenureDays(joiningDate, checkoutDate) {
  if (!joiningDate) return "";
  try {
    return Math.max(1, diffIstDaysInclusive(joiningDate, checkoutDate || new Date()));
  } catch {
    return "";
  }
}

/**
 * Expand a YYYY-MM range into every covered month key (inclusive).
 * E.g. ("2026-11", "2027-01") -> ["2026-11", "2026-12", "2027-01"].
 */
export function expandMonthRange(periodStart, periodEnd = periodStart) {
  if (!MONTH_KEY_RE.test(periodStart || "")) return [];
  const end = MONTH_KEY_RE.test(periodEnd || "") && periodEnd >= periodStart ? periodEnd : periodStart;
  const [sy, sm] = periodStart.split("-").map(Number);
  const [ey, em] = end.split("-").map(Number);
  const out = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 36) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return out;
}

export function resolveExportScope({ range = "month", billingMonth, startMonth, endMonth, buildingId }) {
  const safeRange = ["month", "custom", "all"].includes(range) ? range : "month";
  let monthFilter = null;
  let dateStart = null;
  let dateEnd = null;
  let scopeLabel = "All Time (So Far)";
  let fileSlug = "all-time";

  if (safeRange === "month") {
    const mk = String(billingMonth || getIstCalendarParts().monthKey).trim();
    if (!MONTH_KEY_RE.test(mk)) {
      throw new AppError("billingMonth must be in YYYY-MM format.", 400, "INVALID_MONTH");
    }
    const [y, m] = mk.split("-").map(Number);
    monthFilter = { start: mk, end: mk };
    dateStart = istDateToUtcStart(y, m, 1);
    dateEnd = istDateToUtcEnd(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate());
    scopeLabel = `Month: ${mk}`;
    fileSlug = mk;
  } else if (safeRange === "custom") {
    const s = String(startMonth || "").trim();
    const e = String(endMonth || "").trim();
    if (!MONTH_KEY_RE.test(s) || !MONTH_KEY_RE.test(e) || e < s) {
      throw new AppError("Provide valid startMonth and endMonth (YYYY-MM, end >= start).", 400, "INVALID_MONTH_RANGE");
    }
    const [sy, sm] = s.split("-").map(Number);
    const [ey, em] = e.split("-").map(Number);
    monthFilter = { start: s, end: e };
    dateStart = istDateToUtcStart(sy, sm, 1);
    dateEnd = istDateToUtcEnd(ey, em, new Date(Date.UTC(ey, em, 0)).getUTCDate());
    scopeLabel = `Range: ${s} to ${e}`;
    fileSlug = `${s}_to_${e}`;
  }

  let bFilter = {};
  let uFilter = {};
  let buildingObjectId = null;
  if (buildingId && buildingId !== "ALL") {
    if (!mongoose.isValidObjectId(buildingId)) {
      throw new AppError("Invalid building ID.", 400, "INVALID_ID");
    }
    buildingObjectId = new mongoose.Types.ObjectId(buildingId);
    bFilter = { buildingId: buildingObjectId };
    uFilter = { currentBuildingId: buildingObjectId };
  }

  return {
    range: safeRange,
    monthFilter,
    dateStart,
    dateEnd,
    scopeLabel,
    fileSlug,
    bFilter,
    uFilter,
    buildingObjectId,
  };
}
