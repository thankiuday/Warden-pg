import ExcelJS from "exceljs";
import fs from "fs/promises";
import path from "path";
import mongoose from "mongoose";
import {
  Expense,
  PaymentClaim,
  Subscription,
  TenantStay,
  Ticket,
  WardenSettlement,
} from "../models/index.js";
import { AppError } from "./apiResponse.js";
import { formatDateDDMMMYYYY, getIstCalendarParts, istDateToUtcEnd, istDateToUtcStart } from "./ist.js";
import { paiseToRupees } from "./money.js";
import { getEnv } from "./env.js";

const CURRENCY_FMT = '"₹"#,##0.00';
const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function sanitizeSpreadsheetCell(value) {
  if (typeof value === "number" || typeof value === "boolean" || value === null || value === undefined) {
    return value;
  }
  const str = String(value);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

function sumFormula(col, startRow, endRow, rowCount) {
  return rowCount > 0 ? { formula: `SUM(${col}${startRow}:${col}${endRow})` } : 0;
}

function styleHeaderRow(row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
  row.alignment = { vertical: "middle", horizontal: "left" };
  row.height = 26;
}

function addSummaryBanner(sheet, title, subtitle) {
  sheet.addRow([title]);
  sheet.getRow(1).font = { bold: true, size: 14, color: { argb: "FF111827" } };
  sheet.addRow([subtitle]);
  sheet.getRow(2).font = { italic: true, size: 10, color: { argb: "FF6B7280" } };
  sheet.addRow([]);
}

/**
 * Generate the 4-sheet monthly management Excel workbook for `billingMonth` (YYYY-MM).
 */
export async function generateMonthlyWorkbookBuffer(billingMonth, buildingId = null) {
  const safeMonth = String(billingMonth || "").trim();
  if (!MONTH_KEY_RE.test(safeMonth)) {
    throw new AppError("billingMonth must be in YYYY-MM format.", 400, "INVALID_MONTH");
  }
  const [yearStr, monthStr] = safeMonth.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const monthStart = istDateToUtcStart(year, month, 1);
  const endDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = istDateToUtcEnd(year, month, endDays);

  let bFilter = {};
  if (buildingId && buildingId !== "ALL") {
    if (!mongoose.isValidObjectId(buildingId)) {
      throw new AppError("Invalid building ID.", 400, "INVALID_ID");
    }
    bFilter = { buildingId: new mongoose.Types.ObjectId(buildingId) };
  }

  const [subscriptions, claims, expenses, settlements, tickets, checkouts] = await Promise.all([
    Subscription.find({ billingMonth: safeMonth, ...bFilter }).populate("tenantId", "name phone").lean(),
    PaymentClaim.find({ billingMonth: safeMonth, status: "APPROVED", ...bFilter }).sort({ verifiedAt: 1 }).lean(),
    Expense.find({ billingMonth: safeMonth, ...bFilter }).populate("loggedBy", "name").sort({ createdAt: 1 }).lean(),
    buildingId && buildingId !== "ALL"
      ? Promise.resolve([])
      : WardenSettlement.find({
          settledAt: { $gte: monthStart, $lte: monthEnd },
        })
          .sort({ settledAt: 1 })
          .lean(),
    Ticket.find({ monthKey: safeMonth, ...bFilter }).sort({ createdAt: 1 }).lean(),
    TenantStay.find({
      status: "CHECKED_OUT",
      checkOutDate: { $gte: monthStart, $lte: monthEnd },
      ...bFilter,
    })
      .populate("tenantId", "name phone")
      .sort({ checkOutDate: 1 })
      .lean(),
  ]);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Warden PG Management System";
  workbook.created = new Date();

  // =========================================================================
  // SHEET 1: Rent and Electricity Collections
  // =========================================================================
  const s1 = workbook.addWorksheet("Rent & Electricity");
  addSummaryBanner(
    s1,
    `Rent & Electricity Collections — ${billingMonth}`,
    `Generated on ${formatDateDDMMMYYYY(new Date())} (IST)`
  );

  s1.columns = [
    { key: "tenant", width: 24 },
    { key: "building", width: 20 },
    { key: "room", width: 14 },
    { key: "baseRent", width: 16 },
    { key: "electricity", width: 16 },
    { key: "adjustments", width: 15 },
    { key: "totalBilled", width: 16 },
    { key: "paidAmount", width: 16 },
    { key: "outstanding", width: 16 },
    { key: "status", width: 16 },
    { key: "utr", width: 18 },
    { key: "proofRef", width: 32 },
  ];

  const s1Header = s1.addRow([
    "Tenant Name",
    "Building",
    "Room / Bed",
    "Base Rent (INR)",
    "Electricity (INR)",
    "Adjustments (INR)",
    "Total Billed (INR)",
    "Collected (INR)",
    "Outstanding (INR)",
    "Status",
    "Approved UTRs",
    "Receipt / Archive Link",
  ]);
  styleHeaderRow(s1Header);
  const s1DataStart = s1Header.number + 1;

  const claimsBySub = new Map();
  for (const c of claims) {
    const k = String(c.subscriptionId);
    if (!claimsBySub.has(k)) claimsBySub.set(k, []);
    claimsBySub.get(k).push(c);
  }

  for (const sub of subscriptions) {
    const subClaims = claimsBySub.get(String(sub._id)) || [];
    const utrList = subClaims.map((c) => c.utrNumber).join(", ");
    const archiveLinks = subClaims
      .map((c) => c.cloudinaryUrl || c.receiptNumber)
      .filter(Boolean)
      .join(" | ");
    const outstanding = Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0));

    const r = s1.addRow([
      sanitizeSpreadsheetCell(sub.tenantId?.name || "Tenant"),
      sanitizeSpreadsheetCell(sub.buildingName || "—"),
      sanitizeSpreadsheetCell(`${sub.roomNumber} / ${sub.bedNumber}`),
      paiseToRupees(sub.baseRent),
      paiseToRupees(sub.electricityShare),
      paiseToRupees(sub.adjustments),
      paiseToRupees(sub.totalAmount),
      paiseToRupees(sub.paidAmount),
      paiseToRupees(outstanding),
      sanitizeSpreadsheetCell(sub.status),
      sanitizeSpreadsheetCell(utrList || "—"),
      sanitizeSpreadsheetCell(archiveLinks || "—"),
    ]);

    for (const colIdx of [4, 5, 6, 7, 8, 9]) {
      r.getCell(colIdx).numFmt = CURRENCY_FMT;
    }
  }

  const s1DataEnd = Math.max(s1DataStart, s1.lastRow.number);
  const s1Total = s1.addRow([
    "TOTAL",
    "",
    "",
    sumFormula("D", s1DataStart, s1DataEnd, subscriptions.length),
    sumFormula("E", s1DataStart, s1DataEnd, subscriptions.length),
    sumFormula("F", s1DataStart, s1DataEnd, subscriptions.length),
    sumFormula("G", s1DataStart, s1DataEnd, subscriptions.length),
    sumFormula("H", s1DataStart, s1DataEnd, subscriptions.length),
    sumFormula("I", s1DataStart, s1DataEnd, subscriptions.length),
    "",
    "",
    "",
  ]);
  s1Total.font = { bold: true };
  for (const colIdx of [4, 5, 6, 7, 8, 9]) {
    s1Total.getCell(colIdx).numFmt = CURRENCY_FMT;
  }
  s1.autoFilter = {
    from: { row: s1Header.number, column: 1 },
    to: { row: s1DataEnd, column: 12 },
  };

  // =========================================================================
  // SHEET 2: Expenses and Warden Cash Settlement
  // =========================================================================
  const s2 = workbook.addWorksheet("Expenses & Settlements");
  addSummaryBanner(
    s2,
    `Expenses & Warden Settlements — ${billingMonth}`,
    "Verified property expenses and Warden cash handovers"
  );
  s2.columns = [
    { key: "date", width: 16 },
    { key: "category", width: 20 },
    { key: "paidFrom", width: 18 },
    { key: "amount", width: 16 },
    { key: "status", width: 15 },
    { key: "settled", width: 14 },
    { key: "loggedBy", width: 20 },
    { key: "note", width: 34 },
    { key: "billUrl", width: 32 },
  ];

  const s2Header = s2.addRow([
    "Date",
    "Category",
    "Paid From",
    "Amount (INR)",
    "Approval",
    "Settled",
    "Logged By",
    "Description",
    "Bill Archive Link",
  ]);
  styleHeaderRow(s2Header);
  const s2DataStart = s2Header.number + 1;

  for (const exp of expenses) {
    const r = s2.addRow([
      formatDateDDMMMYYYY(exp.createdAt),
      sanitizeSpreadsheetCell(exp.category),
      sanitizeSpreadsheetCell(exp.paidFrom),
      paiseToRupees(exp.amount),
      sanitizeSpreadsheetCell(exp.approvalStatus),
      exp.isSettledWithOwner ? "YES" : "NO",
      sanitizeSpreadsheetCell(exp.loggedBy?.name || "Staff"),
      sanitizeSpreadsheetCell(exp.note),
      sanitizeSpreadsheetCell(exp.cloudinaryUrl || "Local / Pending Archive"),
    ]);
    r.getCell(4).numFmt = CURRENCY_FMT;
  }

  const s2DataEnd = Math.max(s2DataStart, s2.lastRow.number);
  const s2Total = s2.addRow([
    "TOTAL EXPENSES",
    "",
    "",
    sumFormula("D", s2DataStart, s2DataEnd, expenses.length),
    "",
    "",
    "",
    "",
    "",
  ]);
  s2Total.font = { bold: true };
  s2Total.getCell(4).numFmt = CURRENCY_FMT;
  s2.autoFilter = {
    from: { row: s2Header.number, column: 1 },
    to: { row: s2DataEnd, column: 9 },
  };

  s2.addRow([]);
  const stlHeader = s2.addRow(["Settlement Date", "Reference", "Amount Settled (INR)", "Note"]);
  styleHeaderRow(stlHeader);
  const stlStart = stlHeader.number + 1;
  for (const st of settlements) {
    const r = s2.addRow([
      formatDateDDMMMYYYY(st.settledAt),
      sanitizeSpreadsheetCell(st.referenceNumber),
      paiseToRupees(st.amount),
      sanitizeSpreadsheetCell(st.note || "—"),
    ]);
    r.getCell(3).numFmt = CURRENCY_FMT;
  }
  const stlEnd = Math.max(stlStart, s2.lastRow.number);
  const stlTotal = s2.addRow([
    "TOTAL SETTLED",
    "",
    sumFormula("C", stlStart, stlEnd, settlements.length),
    "",
  ]);
  stlTotal.font = { bold: true };
  stlTotal.getCell(3).numFmt = CURRENCY_FMT;

  // =========================================================================
  // SHEET 3: Complaints and Queries
  // =========================================================================
  const s3 = workbook.addWorksheet("Complaints & Queries");
  addSummaryBanner(
    s3,
    `Complaints & Queries — ${billingMonth}`,
    "Owner-level full ticket log (includes confidential DIRECT_OWNER escalations)"
  );
  s3.columns = [
    { key: "code", width: 18 },
    { key: "date", width: 15 },
    { key: "tenant", width: 22 },
    { key: "room", width: 14 },
    { key: "category", width: 18 },
    { key: "urgency", width: 12 },
    { key: "status", width: 15 },
    { key: "subject", width: 32 },
    { key: "reply", width: 34 },
    { key: "resolvedAt", width: 16 },
    { key: "archive", width: 30 },
  ];

  const s3Header = s3.addRow([
    "Ticket Code",
    "Created Date",
    "Tenant",
    "Room / Bed",
    "Category",
    "Urgency",
    "Status",
    "Subject",
    "Staff Reply",
    "Resolved Date",
    "Photo Archive Link",
  ]);
  styleHeaderRow(s3Header);
  const s3Start = s3Header.number + 1;

  for (const t of tickets) {
    s3.addRow([
      sanitizeSpreadsheetCell(t.ticketCode),
      formatDateDDMMMYYYY(t.createdAt),
      sanitizeSpreadsheetCell(t.tenantName),
      sanitizeSpreadsheetCell(`${t.roomNumber || "-"}/${t.bedNumber || "-"}`),
      sanitizeSpreadsheetCell(t.category),
      sanitizeSpreadsheetCell(t.urgency),
      sanitizeSpreadsheetCell(t.status),
      sanitizeSpreadsheetCell(t.subject),
      sanitizeSpreadsheetCell(t.staffReply || "—"),
      t.resolvedAt ? formatDateDDMMMYYYY(t.resolvedAt) : "—",
      sanitizeSpreadsheetCell(t.cloudinaryUrl || "—"),
    ]);
  }
  const s3End = Math.max(s3Start, s3.lastRow.number);
  s3.autoFilter = {
    from: { row: s3Header.number, column: 1 },
    to: { row: s3End, column: 11 },
  };

  // =========================================================================
  // SHEET 4: Checkouts and Deposit Settlements
  // =========================================================================
  const s4 = workbook.addWorksheet("Checkouts & Deposits");
  addSummaryBanner(
    s4,
    `Checkouts & Security Deposit Settlements — ${billingMonth}`,
    "Itemized deposit refund calculations"
  );
  s4.columns = [
    { key: "date", width: 16 },
    { key: "tenant", width: 22 },
    { key: "room", width: 14 },
    { key: "deposit", width: 16 },
    { key: "advance", width: 16 },
    { key: "rentDue", width: 16 },
    { key: "elecDue", width: 16 },
    { key: "damages", width: 15 },
    { key: "penalty", width: 15 },
    { key: "netRefund", width: 16 },
    { key: "utr", width: 18 },
    { key: "receipt", width: 20 },
  ];

  const s4Header = s4.addRow([
    "Checkout Date",
    "Tenant",
    "Room / Bed",
    "Security Deposit",
    "Advance Adj.",
    "Rent Dues",
    "Electricity Dues",
    "Damages",
    "Notice Penalty",
    "Net Refund",
    "Refund UTR",
    "Receipt No",
  ]);
  styleHeaderRow(s4Header);
  const s4Start = s4Header.number + 1;

  for (const st of checkouts) {
    const cs = st.checkoutSettlement || {};
    const r = s4.addRow([
      formatDateDDMMMYYYY(st.checkOutDate),
      sanitizeSpreadsheetCell(st.tenantId?.name || "Tenant"),
      sanitizeSpreadsheetCell(`${st.roomNumber}/${st.bedNumber}`),
      paiseToRupees(cs.securityDeposit ?? st.securityDeposit),
      paiseToRupees(cs.advanceAdjustment || 0),
      paiseToRupees(cs.outstandingRent || 0),
      paiseToRupees(cs.electricityDues || 0),
      paiseToRupees(cs.damages || 0),
      paiseToRupees(cs.noticePenalty || 0),
      paiseToRupees(cs.netRefund || 0),
      sanitizeSpreadsheetCell(cs.refundUtr || "—"),
      sanitizeSpreadsheetCell(cs.receiptNumber || "—"),
    ]);
    for (const colIdx of [4, 5, 6, 7, 8, 9, 10]) {
      r.getCell(colIdx).numFmt = CURRENCY_FMT;
    }
  }

  const s4End = Math.max(s4Start, s4.lastRow.number);
  const s4Total = s4.addRow([
    "TOTAL",
    "",
    "",
    sumFormula("D", s4Start, s4End, checkouts.length),
    sumFormula("E", s4Start, s4End, checkouts.length),
    sumFormula("F", s4Start, s4End, checkouts.length),
    sumFormula("G", s4Start, s4End, checkouts.length),
    sumFormula("H", s4Start, s4End, checkouts.length),
    sumFormula("I", s4Start, s4End, checkouts.length),
    sumFormula("J", s4Start, s4End, checkouts.length),
    "",
    "",
  ]);
  s4Total.font = { bold: true };
  for (const colIdx of [4, 5, 6, 7, 8, 9, 10]) {
    s4Total.getCell(colIdx).numFmt = CURRENCY_FMT;
  }
  s4.autoFilter = {
    from: { row: s4Header.number, column: 1 },
    to: { row: s4End, column: 12 },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/**
 * Write monthly workbook to a temp path cleanly for worker archival upload.
 */
export async function writeMonthlyWorkbookTempFile(billingMonth) {
  const safeMonth = String(billingMonth || "").trim();
  if (!MONTH_KEY_RE.test(safeMonth)) {
    throw new AppError("billingMonth must be in YYYY-MM format.", 400, "INVALID_MONTH");
  }
  const { backupTmpDir } = getEnv();
  const rootResolved = path.resolve(backupTmpDir);
  await fs.mkdir(rootResolved, { recursive: true });
  const fileName = `warden-pg-report-${safeMonth}-${getIstCalendarParts().dateKey}.xlsx`;
  const fullPath = path.resolve(rootResolved, fileName);
  if (!fullPath.startsWith(rootResolved + path.sep)) {
    throw new AppError("Invalid backup report path.", 400, "INVALID_FILE_PATH");
  }
  const buffer = await generateMonthlyWorkbookBuffer(safeMonth);
  await fs.writeFile(fullPath, buffer, { mode: 0o600 });
  return { fullPath, fileName, sizeBytes: buffer.length };
}
