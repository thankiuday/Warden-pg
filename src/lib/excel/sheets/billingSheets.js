import { getDisplayRentStatus } from "../../billing.js";
import { diffIstDaysInclusive, formatDateDDMMMYYYY } from "../../ist.js";
import { paiseToRupees } from "../../money.js";
import { buildFileUrl } from "../dataLoader.js";
import {
  addBanner,
  applyStatusBadge,
  CURRENCY_FMT,
  freezeAndFilter,
  makeHyperlinkCell,
  PCT_FMT,
  safeDate,
  sanitizeSpreadsheetCell,
  styleHeaderRow,
  styleSubHeaderRow,
  styleTotalRow,
  subtotalFormula,
  sumFormula,
  sumIfFormula,
  TAB_COLORS,
} from "../helpers.js";

/**
 * Rent Cycles — cleanly flags active vs deleted tenants and shows payment source!
 */
export function buildRentCyclesSheet(workbook, data, scope) {
  const s = workbook.addWorksheet("Rent Cycles", {
    properties: { tabColor: { argb: TAB_COLORS.TENANTS } },
  });

  const activeSubs = data.activeSubscriptions;
  const totalBilled = activeSubs.reduce((a, x) => a + Number(x.totalAmount || 0), 0);
  const totalPaid = activeSubs.reduce((a, x) => a + Number(x.paidAmount || 0), 0);
  addBanner(
    s,
    "Rent Billing Cycles (Active Tenants)",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName} · Generated: ${formatDateDDMMMYYYY(new Date())} (IST)`,
    [
      { label: "Active Cycles", value: activeSubs.length },
      { label: "Total Billed", value: paiseToRupees(totalBilled), currency: true },
      { label: "Total Paid", value: paiseToRupees(totalPaid), currency: true },
      { label: "Outstanding", value: paiseToRupees(Math.max(0, totalBilled - totalPaid)), currency: true },
    ],
    18
  );

  s.columns = [
    { width: 12 }, { width: 22 }, { width: 14 }, { width: 18 }, { width: 12 },
    { width: 14 }, { width: 14 }, { width: 14 },
    { width: 14 }, { width: 10 }, { width: 22 }, { width: 14 }, { width: 13 },
    { width: 15 }, { width: 14 }, { width: 15 }, { width: 14 }, { width: 13 },
  ];

  const header = s.addRow([
    "Month", "Tenant Name", "Mobile", "Building", "Room / Bed",
    "Cycle Start", "Cycle End", "Due Date",
    "Base Rent (₹)", "Pro-Rata?", "Pro-Rata Note", "Legacy Elec (₹)", "Adj (₹)",
    "Total Billed (₹)", "Paid (₹)", "Outstanding (₹)", "Status", "Tenant Active?",
  ]);
  styleHeaderRow(header, TAB_COLORS.TENANTS, 18);
  const start = header.number + 1;

  const pendingClaimBySub = new Set(
    data.rentClaims.filter((c) => c.status === "PENDING" && c.subscriptionId).map((c) => String(c.subscriptionId))
  );
  for (const sub of data.subscriptions) {
    const isActive = Boolean(sub.tenantId && !sub.tenantId.isDeleted);
    const out = sub.status === "CLOSED" ? 0 : Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0));
    const displayStatus = getDisplayRentStatus(sub, {
      hasPendingClaim: pendingClaimBySub.has(String(sub._id)),
    });
    const r = s.addRow([
      sanitizeSpreadsheetCell(sub.billingMonth),
      sanitizeSpreadsheetCell(sub.tenantId?.name || "(Deleted Tenant)"),
      sanitizeSpreadsheetCell(sub.tenantId?.phone || "—"),
      sanitizeSpreadsheetCell(sub.buildingName || "—"),
      sanitizeSpreadsheetCell(`${sub.roomNumber}/${sub.bedNumber}`),
      safeDate(sub.cycleStart),
      safeDate(sub.cycleEnd),
      safeDate(sub.dueDate),
      paiseToRupees(sub.baseRent || 0),
      sub.isProRata ? "YES" : "NO",
      sanitizeSpreadsheetCell(sub.proRataBreakdown || "—"),
      paiseToRupees(sub.electricityShare || 0),
      paiseToRupees(sub.adjustments || 0),
      paiseToRupees(sub.totalAmount || 0),
      paiseToRupees(sub.paidAmount || 0),
      paiseToRupees(out),
      displayStatus,
      isActive ? "YES" : "NO",
    ]);
    for (const c of [9, 12, 13, 14, 15, 16]) r.getCell(c).numFmt = CURRENCY_FMT;
    applyStatusBadge(r.getCell(17), displayStatus);
  }

  const end = Math.max(start, s.lastRow.number);
  const tot = s.addRow([
    "TOTAL (Filtered)", "", "", "", "", "", "", "",
    subtotalFormula("I", start, end, data.subscriptions.length), "", "",
    subtotalFormula("L", start, end, data.subscriptions.length),
    subtotalFormula("M", start, end, data.subscriptions.length),
    subtotalFormula("N", start, end, data.subscriptions.length),
    subtotalFormula("O", start, end, data.subscriptions.length),
    subtotalFormula("P", start, end, data.subscriptions.length),
    "", "",
  ]);
  styleTotalRow(tot, 18);
  for (const c of [9, 12, 13, 14, 15, 16]) tot.getCell(c).numFmt = CURRENCY_FMT;

  s.addRow([]);
  const mhTitle = s.addRow(["Month-wise Rent Summary (Active Tenants Only)"]);
  s.mergeCells(mhTitle.number, 1, mhTitle.number, 5);
  styleSubHeaderRow(mhTitle, 5);
  const mh = s.addRow(["Month", "Billed (₹)", "Collected (₹)", "Pending (₹)", "Collection %"]);
  styleHeaderRow(mh, TAB_COLORS.TENANTS, 5);
  const months = Array.from(new Set(activeSubs.map((x) => x.billingMonth))).sort();
  const mStart = mh.number + 1;
  for (const mk of months) {
    const mSubs = activeSubs.filter((x) => x.billingMonth === mk);
    const mb = mSubs.reduce((a, x) => a + Number(x.totalAmount || 0), 0);
    const mp = mSubs.reduce((a, x) => a + Number(x.paidAmount || 0), 0);
    const mo = Math.max(0, mb - mp);
    const rn = s.lastRow.number + 1;
    const r = s.addRow([
      mk,
      paiseToRupees(mb),
      paiseToRupees(mp),
      paiseToRupees(mo),
      { formula: `IF(B${rn}>0,C${rn}/B${rn},0)` },
    ]);
    for (const c of [2, 3, 4]) r.getCell(c).numFmt = CURRENCY_FMT;
    r.getCell(5).numFmt = PCT_FMT;
  }
  const mEnd = Math.max(mStart, s.lastRow.number);
  const mTot = s.addRow([
    "TOTAL",
    sumFormula("B", mStart, mEnd, months.length),
    sumFormula("C", mStart, mEnd, months.length),
    sumFormula("D", mStart, mEnd, months.length),
    months.length > 0 ? { formula: `IF(B${mEnd + 1}>0,C${mEnd + 1}/B${mEnd + 1},0)` } : 0,
  ]);
  styleTotalRow(mTot, 5);
  for (const c of [2, 3, 4]) mTot.getCell(c).numFmt = CURRENCY_FMT;
  mTot.getCell(5).numFmt = PCT_FMT;

  freezeAndFilter(s, header.number, end, 18);
  return s;
}

/**
 * Rent Payments — merges Portal PaymentClaims AND Onboarding/Direct LedgerEntry RENT_COLLECTION!
 */
export function buildRentPaymentsSheet(workbook, data, scope) {
  const s = workbook.addWorksheet("Rent Payments", {
    properties: { tabColor: { argb: TAB_COLORS.TENANTS } },
  });

  const combinedRows = [];
  for (const e of data.onboardingRentEntries) {
    combinedRows.push({
      date: e.occurredAt || e.createdAt,
      month: e.billingMonth,
      tenantName: e.tenantId?.name || "Tenant",
      buildingName: data.buildingMap.get(String(e.buildingId))?.name || e.tenantId?.buildingName || "—",
      roomBed: e.tenantId?.roomNumber ? `${e.tenantId.roomNumber}/${e.tenantId.bedNumber || "-"}` : "—",
      amountPaise: Number(e.amount || 0),
      source: "ONBOARDING / DIRECT",
      status: "APPROVED",
      utr: e.txRef || "—",
      receipt: e.txRef || "—",
      verifiedBy: "Staff",
      verifiedAt: e.occurredAt,
      reason: e.description || "Initial rent collected during onboarding",
      proofUrl: "—",
    });
  }
  for (const c of data.rentClaims) {
    combinedRows.push({
      date: c.createdAt,
      month: c.billingMonth,
      tenantName: c.tenantName,
      buildingName: c.buildingName || "—",
      roomBed: `${c.roomNumber}/${c.bedNumber}`,
      amountPaise: Number(c.amountPaid || 0),
      source: `PORTAL (${c.paidTo})`,
      status: c.status,
      utr: c.utrNumber || "—",
      receipt: c.receiptNumber || "—",
      verifiedBy: c.verifiedBy?.name || "—",
      verifiedAt: c.verifiedAt,
      reason: c.rejectionReason || "—",
      proofUrl: buildFileUrl(data.baseUrl, "claims", c._id, c.cloudinaryUrl, c.localFilePath),
    });
  }
  combinedRows.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  const approved = combinedRows.filter((c) => c.status === "APPROVED").reduce((a, x) => a + x.amountPaise, 0);
  const pending = combinedRows.filter((c) => c.status === "PENDING").reduce((a, x) => a + x.amountPaise, 0);
  addBanner(
    s,
    "Rent Payments (Portal + Onboarding + Direct Cash)",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName}`,
    [
      { label: "Total Records", value: combinedRows.length },
      { label: "Approved / Collected", value: paiseToRupees(approved), currency: true },
      { label: "Pending", value: paiseToRupees(pending), currency: true },
    ],
    14
  );

  s.columns = [
    { width: 14 }, { width: 12 }, { width: 22 }, { width: 18 }, { width: 12 },
    { width: 14 }, { width: 19 }, { width: 14 }, { width: 19 }, { width: 20 },
    { width: 16 }, { width: 14 }, { width: 32 }, { width: 14 },
  ];

  const header = s.addRow([
    "Date", "Month", "Tenant Name", "Building", "Room / Bed",
    "Amount (₹)", "Source", "Status", "UTR / Tx Ref", "Receipt No",
    "Verified By", "Verified Date", "Details / Reason", "Proof File",
  ]);
  styleHeaderRow(header, TAB_COLORS.TENANTS, 14);
  const start = header.number + 1;

  for (const x of combinedRows) {
    const r = s.addRow([
      safeDate(x.date),
      sanitizeSpreadsheetCell(x.month),
      sanitizeSpreadsheetCell(x.tenantName),
      sanitizeSpreadsheetCell(x.buildingName),
      sanitizeSpreadsheetCell(x.roomBed),
      paiseToRupees(x.amountPaise),
      sanitizeSpreadsheetCell(x.source),
      sanitizeSpreadsheetCell(x.status),
      sanitizeSpreadsheetCell(x.utr),
      sanitizeSpreadsheetCell(x.receipt),
      sanitizeSpreadsheetCell(x.verifiedBy),
      safeDate(x.verifiedAt),
      sanitizeSpreadsheetCell(x.reason),
      makeHyperlinkCell("View Proof", x.proofUrl),
    ]);
    r.getCell(6).numFmt = CURRENCY_FMT;
    applyStatusBadge(r.getCell(8), x.status);
    if (x.proofUrl !== "—") r.getCell(14).font = { color: { argb: "FF2563EB" }, underline: true };
  }

  const end = Math.max(start, s.lastRow.number);
  const tot = s.addRow([
    "TOTAL (Filtered)", "", "", "", "",
    subtotalFormula("F", start, end, combinedRows.length),
    "", "", "", "", "", "", "", "",
  ]);
  styleTotalRow(tot, 14);
  tot.getCell(6).numFmt = CURRENCY_FMT;

  const appRow = s.addRow(["APPROVED TOTAL", "", "", "", "", sumIfFormula("H", "APPROVED", "F", start, end, combinedRows.length)]);
  appRow.getCell(6).numFmt = CURRENCY_FMT;
  const penRow = s.addRow(["PENDING TOTAL", "", "", "", "", sumIfFormula("H", "PENDING", "F", start, end, combinedRows.length)]);
  penRow.getCell(6).numFmt = CURRENCY_FMT;

  freezeAndFilter(s, header.number, end, 14);
  return s;
}

/**
 * AC Bills (By Tenant) — clickable hyperlinks + Days Pending!
 */
export function buildAcBillsSheet(workbook, data, scope) {
  const s = workbook.addWorksheet("AC Bills (By Tenant)", {
    properties: { tabColor: { argb: TAB_COLORS.ELECTRICITY } },
  });

  const rows = [];
  for (const r of data.acReadings) {
    const allocs = r.allocations?.length ? r.allocations : [null];
    for (const a of allocs) rows.push({ r, a });
  }

  const totalSharesPaise = rows.reduce((acc, x) => acc + Number(x.a?.amountPaise || 0), 0);
  const paidSharesPaise = rows
    .filter((x) => x.a?.status === "PAID")
    .reduce((acc, x) => acc + Number(x.a?.amountPaise || 0), 0);

  addBanner(
    s,
    "AC Room Electricity Bills (By Tenant)",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName}`,
    [
      { label: "Total Share Rows", value: rows.length },
      { label: "Total AC Shares", value: paiseToRupees(totalSharesPaise), currency: true },
      { label: "Collected", value: paiseToRupees(paidSharesPaise), currency: true },
      { label: "Unpaid / Pending", value: paiseToRupees(totalSharesPaise - paidSharesPaise), currency: true },
    ],
    21
  );

  s.columns = [
    { width: 12 }, { width: 16 }, { width: 18 }, { width: 10 }, { width: 14 },
    { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 14 }, { width: 16 },
    { width: 22 }, { width: 8 }, { width: 10 }, { width: 14 }, { width: 18 },
    { width: 12 }, { width: 18 }, { width: 14 }, { width: 20 }, { width: 14 },
  ];

  const header = s.addRow([
    "Month", "Period Label", "Building", "Room No", "Entry Mode",
    "Prev Reading", "Curr Reading", "Room Units", "Rate (₹/u)", "Room Bill (₹)", "Room Progress",
    "Tenant Name", "Bed", "Share %", "Tenant Share (₹)", "Payment Status",
    "Days Pending", "Paid By", "Paid Date", "Receipt No", "Meter Photo",
  ]);
  styleHeaderRow(header, TAB_COLORS.ELECTRICITY, 21);
  const start = header.number + 1;

  for (const { r, a } of rows) {
    const isPaid = a?.status === "PAID";
    const refDate = r.approvedAt || r.createdAt;
    const daysPending =
      !isPaid && a && refDate && new Date(refDate) < new Date()
        ? Math.max(0, diffIstDaysInclusive(refDate, new Date()) - 1)
        : 0;
    const photoUrl = buildFileUrl(data.baseUrl, "ac-meters", r._id, r.cloudinaryUrl, r.localPhotoPath);
    const billableAllocs = (r.allocations || []).filter((x) => Number(x.amountPaise || 0) > 0);
    const paidAllocsCount = billableAllocs.filter((x) => x.status === "PAID").length;
    const roomProgressText = billableAllocs.length
      ? `${paidAllocsCount}/${billableAllocs.length} paid (${r.status === "PAID" ? "ALL PAID" : r.status === "PARTIALLY_PAID" ? "PARTIAL" : r.status})`
      : String(r.status || "—");

    const row = s.addRow([
      sanitizeSpreadsheetCell(r.billingMonth),
      sanitizeSpreadsheetCell(r.periodLabel || r.billingMonth),
      sanitizeSpreadsheetCell(r.buildingName || "—"),
      sanitizeSpreadsheetCell(r.roomNumber),
      sanitizeSpreadsheetCell(r.entryMode || "METER_DIFF"),
      r.previousReading ?? 0,
      r.currentReading ?? 0,
      r.unitsConsumed ?? 0,
      paiseToRupees(r.ratePerUnitPaise || 0),
      paiseToRupees(r.totalBillPaise || 0),
      sanitizeSpreadsheetCell(roomProgressText),
      sanitizeSpreadsheetCell(a?.tenantName || "(No active tenant)"),
      sanitizeSpreadsheetCell(a?.bedNumber || "—"),
      a ? Number(a.shareRatio || 0) : 0,
      a ? paiseToRupees(a.amountPaise || 0) : 0,
      sanitizeSpreadsheetCell(a ? a.status || "UNPAID" : "—"),
      isPaid ? 0 : daysPending,
      sanitizeSpreadsheetCell(a?.paidByTenantName || "—"),
      safeDate(a?.paidAt),
      sanitizeSpreadsheetCell(a?.receiptNumber || "—"),
      makeHyperlinkCell("View Photo", photoUrl),
    ]);
    for (const c of [9, 10, 15]) row.getCell(c).numFmt = CURRENCY_FMT;
    row.getCell(14).numFmt = PCT_FMT;
    applyStatusBadge(row.getCell(11), r.status);
    applyStatusBadge(row.getCell(16), a ? a.status || "UNPAID" : "");
    if (photoUrl !== "—") row.getCell(21).font = { color: { argb: "FF2563EB" }, underline: true };
  }

  const end = Math.max(start, s.lastRow.number);
  const tot = s.addRow([
    "TOTAL (Filtered)", "", "", "", "", "", "", "", "", "", "", "", "", "",
    subtotalFormula("O", start, end, rows.length),
    "", "", "", "", "", "",
  ]);
  styleTotalRow(tot, 21);
  tot.getCell(15).numFmt = CURRENCY_FMT;

  const paidRow = s.addRow(["PAID SHARES", "", "", "", "", "", "", "", "", "", "", "", "", "", sumIfFormula("P", "PAID", "O", start, end, rows.length)]);
  paidRow.getCell(15).numFmt = CURRENCY_FMT;
  const unpaidRow = s.addRow(["UNPAID SHARES", "", "", "", "", "", "", "", "", "", "", "", "", "", sumIfFormula("P", "UNPAID", "O", start, end, rows.length)]);
  unpaidRow.getCell(15).numFmt = CURRENCY_FMT;
  const pendRow = s.addRow(["PENDING VERIFICATION", "", "", "", "", "", "", "", "", "", "", "", "", "", sumIfFormula("P", "PENDING_VERIFICATION", "O", start, end, rows.length)]);
  pendRow.getCell(15).numFmt = CURRENCY_FMT;

  s.addRow([]);
  const mTitle = s.addRow(["Month-wise AC Billing Summary"]);
  s.mergeCells(mTitle.number, 1, mTitle.number, 6);
  styleSubHeaderRow(mTitle, 6);
  const mh = s.addRow(["Month", "Rooms Billed", "Total Units", "Total Billed (₹)", "Collected (₹)", "Unpaid (₹)"]);
  styleHeaderRow(mh, TAB_COLORS.ELECTRICITY, 6);
  const months = Array.from(new Set(data.acReadings.map((r) => r.billingMonth))).sort();
  const mStart = mh.number + 1;
  for (const mk of months) {
    const mReadings = data.acReadings.filter((r) => r.billingMonth === mk);
    const units = mReadings.reduce((a, x) => a + Number(x.unitsConsumed || 0), 0);
    const billed = mReadings.reduce((a, x) => a + Number(x.totalBillPaise || 0), 0);
    const collected = data.acPayments
      .filter((p) => p.billingMonth === mk && p.status === "APPROVED")
      .reduce((a, x) => a + Number(x.amountPaidPaise || 0), 0);
    const row = s.addRow([
      mk, mReadings.length, units,
      paiseToRupees(billed), paiseToRupees(collected), paiseToRupees(Math.max(0, billed - collected)),
    ]);
    for (const c of [4, 5, 6]) row.getCell(c).numFmt = CURRENCY_FMT;
  }
  const mEnd = Math.max(mStart, s.lastRow.number);
  const mTot = s.addRow([
    "TOTAL",
    sumFormula("B", mStart, mEnd, months.length),
    sumFormula("C", mStart, mEnd, months.length),
    sumFormula("D", mStart, mEnd, months.length),
    sumFormula("E", mStart, mEnd, months.length),
    sumFormula("F", mStart, mEnd, months.length),
  ]);
  styleTotalRow(mTot, 6);
  for (const c of [4, 5, 6]) mTot.getCell(c).numFmt = CURRENCY_FMT;

  freezeAndFilter(s, header.number, end, 21);
  return s;
}

/**
 * AC Payments Log — clickable proof & receipt links.
 */
export function buildAcPaymentsSheet(workbook, data, scope) {
  const s = workbook.addWorksheet("AC Payments Log", {
    properties: { tabColor: { argb: TAB_COLORS.ELECTRICITY } },
  });

  const approved = data.acPayments.filter((p) => p.status === "APPROVED").reduce((a, x) => a + Number(x.amountPaidPaise || 0), 0);
  const pending = data.acPayments.filter((p) => p.status === "PENDING").reduce((a, x) => a + Number(x.amountPaidPaise || 0), 0);
  addBanner(
    s,
    "AC Bill Payment Proofs & Approvals",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName}`,
    [
      { label: "Total Payments", value: data.acPayments.length },
      { label: "Approved", value: paiseToRupees(approved), currency: true },
      { label: "Pending", value: paiseToRupees(pending), currency: true },
    ],
    16
  );

  s.columns = [
    { width: 14 }, { width: 12 }, { width: 16 }, { width: 18 }, { width: 10 },
    { width: 20 }, { width: 15 }, { width: 28 }, { width: 14 }, { width: 14 },
    { width: 18 }, { width: 20 }, { width: 18 }, { width: 14 }, { width: 24 }, { width: 14 },
  ];

  const header = s.addRow([
    "Date", "Month", "Period", "Building", "Room No",
    "Payer Name", "Scope", "Covered Roommates", "Amount (₹)", "Status",
    "12-Digit UTR", "Receipt No", "Verified By", "Verified Date", "Rejection Reason", "Proof File",
  ]);
  styleHeaderRow(header, TAB_COLORS.ELECTRICITY, 16);
  const start = header.number + 1;

  for (const p of data.acPayments) {
    const covered = (p.coveredShares || [])
      .map((cs) => `${cs.tenantName} (₹${paiseToRupees(cs.amountPaise)})`)
      .join(", ");
    const proofUrl = buildFileUrl(data.baseUrl, "ac-payments", p._id, p.cloudinaryUrl, p.localFilePath);
    const row = s.addRow([
      safeDate(p.createdAt),
      sanitizeSpreadsheetCell(p.billingMonth),
      sanitizeSpreadsheetCell(p.periodLabel || p.billingMonth),
      sanitizeSpreadsheetCell(p.buildingName || "—"),
      sanitizeSpreadsheetCell(p.roomNumber),
      sanitizeSpreadsheetCell(p.payerTenantName),
      sanitizeSpreadsheetCell(p.paymentScope),
      sanitizeSpreadsheetCell(covered || "—"),
      paiseToRupees(p.amountPaidPaise || 0),
      sanitizeSpreadsheetCell(p.status),
      sanitizeSpreadsheetCell(p.utrNumber || "—"),
      sanitizeSpreadsheetCell(p.receiptNumber || "—"),
      sanitizeSpreadsheetCell(p.verifiedBy?.name || "—"),
      safeDate(p.verifiedAt),
      sanitizeSpreadsheetCell(p.rejectionReason || "—"),
      makeHyperlinkCell("View Proof", proofUrl),
    ]);
    row.getCell(9).numFmt = CURRENCY_FMT;
    applyStatusBadge(row.getCell(10), p.status);
    if (proofUrl !== "—") row.getCell(16).font = { color: { argb: "FF2563EB" }, underline: true };
  }

  const end = Math.max(start, s.lastRow.number);
  const tot = s.addRow([
    "TOTAL (Filtered)", "", "", "", "", "", "", "",
    subtotalFormula("I", start, end, data.acPayments.length),
    "", "", "", "", "", "", "",
  ]);
  styleTotalRow(tot, 16);
  tot.getCell(9).numFmt = CURRENCY_FMT;
  freezeAndFilter(s, header.number, end, 16);
  return s;
}
