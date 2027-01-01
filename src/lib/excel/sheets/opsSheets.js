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
 * Expenses, Staff Salaries, Warden Settlements + Category Breakdown + Electricity cross-reference.
 */
export function buildExpensesSalariesSheet(workbook, data, scope) {
  const s = workbook.addWorksheet("Expenses & Salaries", {
    properties: { tabColor: { argb: TAB_COLORS.EXPENSES } },
  });

  const expTotal = data.expenses.filter((e) => e.approvalStatus === "APPROVED").reduce((a, x) => a + Number(x.amount || 0), 0);
  const salTotal = data.salaries.reduce((a, x) => a + Number(x.amountPaise || 0), 0);
  const utilTotal = data.utilityBills.reduce((a, x) => a + Number(x.billAmountPaise || 0), 0);
  addBanner(
    s,
    "Expenses, Staff Salaries & Outflows",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName}`,
    [
      { label: "Approved Expenses", value: paiseToRupees(expTotal), currency: true },
      { label: "Staff Salaries", value: paiseToRupees(salTotal), currency: true },
      { label: "Main Elec Bills*", value: paiseToRupees(utilTotal), currency: true },
      { label: "Combined Outflow", value: paiseToRupees(expTotal + salTotal + utilTotal), currency: true },
    ],
    11
  );

  s.columns = [
    { width: 14 }, { width: 12 }, { width: 18 }, { width: 20 }, { width: 15 },
    { width: 14 }, { width: 14 }, { width: 12 }, { width: 18 }, { width: 32 }, { width: 14 },
  ];

  const t1 = s.addRow(["1. Property Expenses"]);
  s.mergeCells(t1.number, 1, t1.number, 11);
  styleSubHeaderRow(t1, 11);
  const h1 = s.addRow([
    "Date", "Month", "Building", "Category", "Paid From",
    "Amount (₹)", "Approval", "Settled?", "Logged By", "Description", "Bill File",
  ]);
  styleHeaderRow(h1, TAB_COLORS.EXPENSES, 11);
  const eStart = h1.number + 1;
  for (const e of data.expenses) {
    const url = buildFileUrl(data.baseUrl, "expenses", e._id, e.cloudinaryUrl, e.localFilePath);
    const r = s.addRow([
      safeDate(e.createdAt),
      sanitizeSpreadsheetCell(e.billingMonth),
      sanitizeSpreadsheetCell(e.buildingName || "—"),
      sanitizeSpreadsheetCell(e.category),
      sanitizeSpreadsheetCell(e.paidFrom),
      paiseToRupees(e.amount || 0),
      sanitizeSpreadsheetCell(e.approvalStatus),
      e.isSettledWithOwner ? "YES" : "NO",
      sanitizeSpreadsheetCell(e.loggedBy?.name || "—"),
      sanitizeSpreadsheetCell(e.note),
      makeHyperlinkCell("View Bill", url),
    ]);
    r.getCell(6).numFmt = CURRENCY_FMT;
    applyStatusBadge(r.getCell(7), e.approvalStatus);
    if (url !== "—") r.getCell(11).font = { color: { argb: "FF2563EB" }, underline: true };
  }
  const eEnd = Math.max(eStart, s.lastRow.number);
  const eTot = s.addRow(["TOTAL EXPENSES", "", "", "", "", subtotalFormula("F", eStart, eEnd, data.expenses.length), "", "", "", "", ""]);
  styleTotalRow(eTot, 11);
  eTot.getCell(6).numFmt = CURRENCY_FMT;
  const eApp = s.addRow(["APPROVED EXPENSES", "", "", "", "", sumIfFormula("G", "APPROVED", "F", eStart, eEnd, data.expenses.length)]);
  eApp.getCell(6).numFmt = CURRENCY_FMT;

  s.addRow([]);

  const t2 = s.addRow(["2. Staff Salaries & Advances"]);
  s.mergeCells(t2.number, 1, t2.number, 10);
  styleSubHeaderRow(t2, 10);
  const h2 = s.addRow([
    "Paid Date", "Month", "Building", "Staff Name", "Role",
    "Amount (₹)", "Type", "Mode", "Reference", "Notes",
  ]);
  styleHeaderRow(h2, TAB_COLORS.EXPENSES, 10);
  const salStart = h2.number + 1;
  for (const p of data.salaries) {
    const r = s.addRow([
      safeDate(p.paidAt),
      sanitizeSpreadsheetCell(p.billingMonth),
      sanitizeSpreadsheetCell(data.buildingMap.get(String(p.buildingId))?.name || "—"),
      sanitizeSpreadsheetCell(p.staffName),
      sanitizeSpreadsheetCell(p.staffRole),
      paiseToRupees(p.amountPaise || 0),
      sanitizeSpreadsheetCell(p.type),
      sanitizeSpreadsheetCell(p.paymentMode),
      sanitizeSpreadsheetCell(p.referenceNumber || "—"),
      sanitizeSpreadsheetCell(p.notes || "—"),
    ]);
    r.getCell(6).numFmt = CURRENCY_FMT;
  }
  const salEnd = Math.max(salStart, s.lastRow.number);
  const salTot = s.addRow(["TOTAL SALARIES", "", "", "", "", sumFormula("F", salStart, salEnd, data.salaries.length), "", "", "", ""]);
  styleTotalRow(salTot, 10);
  salTot.getCell(6).numFmt = CURRENCY_FMT;

  s.addRow([]);

  const t3 = s.addRow(["3. Warden Cash Settlements"]);
  s.mergeCells(t3.number, 1, t3.number, 4);
  styleSubHeaderRow(t3, 4);
  const h3 = s.addRow(["Settlement Date", "Reference", "Amount Settled (₹)", "Note"]);
  styleHeaderRow(h3, TAB_COLORS.EXPENSES, 4);
  const stStart = h3.number + 1;
  for (const st of data.settlements) {
    const r = s.addRow([
      safeDate(st.settledAt),
      sanitizeSpreadsheetCell(st.referenceNumber),
      paiseToRupees(st.amount || 0),
      sanitizeSpreadsheetCell(st.note || "—"),
    ]);
    r.getCell(3).numFmt = CURRENCY_FMT;
  }
  const stEnd = Math.max(stStart, s.lastRow.number);
  const stTot = s.addRow(["TOTAL SETTLED", "", sumFormula("C", stStart, stEnd, data.settlements.length), ""]);
  styleTotalRow(stTot, 4);
  stTot.getCell(3).numFmt = CURRENCY_FMT;

  s.addRow([]);
  const t4 = s.addRow(["4. Outflow Breakdown by Category"]);
  s.mergeCells(t4.number, 1, t4.number, 3);
  styleSubHeaderRow(t4, 3);
  const h4 = s.addRow(["Category", "Amount (₹)", "% of Outflow"]);
  styleHeaderRow(h4, TAB_COLORS.EXPENSES, 3);
  const cats = new Map();
  for (const e of data.expenses) {
    if (e.approvalStatus === "APPROVED") cats.set(e.category, (cats.get(e.category) || 0) + Number(e.amount || 0));
  }
  if (salTotal > 0) cats.set("STAFF_SALARIES", salTotal);
  if (utilTotal > 0) cats.set("BUILDING_ELECTRICITY (see tab)", utilTotal);
  const grandOut = expTotal + salTotal + utilTotal;
  for (const [k, amt] of cats.entries()) {
    const r = s.addRow([k, paiseToRupees(amt), grandOut > 0 ? amt / grandOut : 0]);
    r.getCell(2).numFmt = CURRENCY_FMT;
    r.getCell(3).numFmt = PCT_FMT;
  }
  const noteRow = s.addRow(["*Building DISCOM bills are tracked in full on the 'Building Electricity' tab."]);
  s.mergeCells(noteRow.number, 1, noteRow.number, 8);
  noteRow.getCell(1).font = { italic: true, size: 9, color: { argb: "FF64748B" } };

  s.views = [{ state: "frozen", ySplit: 3 }];
  return s;
}

/**
 * Checkouts & Deposit Settlements sheet.
 */
export function buildCheckoutsSheet(workbook, data, scope) {
  const s = workbook.addWorksheet("Checkouts & Deposits", {
    properties: { tabColor: { argb: TAB_COLORS.OPS } },
  });

  addBanner(
    s,
    "Checkouts & Security Deposit Settlements",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName}`,
    [{ label: "Checkouts", value: data.checkouts.length }],
    15
  );

  s.columns = [
    { width: 14 }, { width: 22 }, { width: 18 }, { width: 12 },
    { width: 15 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 },
    { width: 14 }, { width: 14 }, { width: 15 }, { width: 14 }, { width: 18 }, { width: 20 },
  ];

  const header = s.addRow([
    "Checkout Date", "Tenant", "Building", "Room / Bed",
    "Security Deposit (₹)", "Advance Adj (₹)", "Rent Due (₹)", "AC Bill Due (₹)", "Total Elec Due (₹)",
    "Damages (₹)", "Notice Penalty (₹)", "Net Refund (₹)", "Refund Status", "Refund UTR", "Receipt No",
  ]);
  styleHeaderRow(header, TAB_COLORS.OPS, 15);
  const start = header.number + 1;

  for (const st of data.checkouts) {
    const cs = st.checkoutSettlement || {};
    const r = s.addRow([
      safeDate(st.checkOutDate),
      sanitizeSpreadsheetCell(st.tenantId?.name || "Tenant"),
      sanitizeSpreadsheetCell(data.buildingMap.get(String(st.buildingId))?.name || "—"),
      sanitizeSpreadsheetCell(`${st.roomNumber}/${st.bedNumber}`),
      paiseToRupees(cs.securityDeposit ?? st.securityDeposit ?? 0),
      paiseToRupees(cs.advanceAdjustment || 0),
      paiseToRupees(cs.outstandingRent || 0),
      paiseToRupees(cs.acDuesPaise || 0),
      paiseToRupees(cs.electricityDues || 0),
      paiseToRupees(cs.damages || 0),
      paiseToRupees(cs.noticePenalty || 0),
      paiseToRupees(cs.netRefund || 0),
      sanitizeSpreadsheetCell(cs.refundStatus || "—"),
      sanitizeSpreadsheetCell(cs.refundUtr || "—"),
      sanitizeSpreadsheetCell(cs.receiptNumber || "—"),
    ]);
    for (const c of [5, 6, 7, 8, 9, 10, 11, 12]) r.getCell(c).numFmt = CURRENCY_FMT;
  }

  const end = Math.max(start, s.lastRow.number);
  const tot = s.addRow([
    "TOTAL (Filtered)", "", "", "",
    subtotalFormula("E", start, end, data.checkouts.length),
    subtotalFormula("F", start, end, data.checkouts.length),
    subtotalFormula("G", start, end, data.checkouts.length),
    subtotalFormula("H", start, end, data.checkouts.length),
    subtotalFormula("I", start, end, data.checkouts.length),
    subtotalFormula("J", start, end, data.checkouts.length),
    subtotalFormula("K", start, end, data.checkouts.length),
    subtotalFormula("L", start, end, data.checkouts.length),
    "", "", "",
  ]);
  styleTotalRow(tot, 15);
  for (const c of [5, 6, 7, 8, 9, 10, 11, 12]) tot.getCell(c).numFmt = CURRENCY_FMT;
  freezeAndFilter(s, header.number, end, 15);
  return s;
}

/**
 * Tickets, Leave Notices, Leads, Assets, Visitors, Checklists & Mess Skips.
 */
export function buildTicketsOpsSheet(workbook, data, scope) {
  const s = workbook.addWorksheet("Tickets & Ops", {
    properties: { tabColor: { argb: TAB_COLORS.OPS } },
  });

  const rated = data.tickets.filter((t) => Number(t.rating) > 0);
  const avgRating = rated.length ? (rated.reduce((a, t) => a + Number(t.rating), 0) / rated.length).toFixed(1) : "—";
  addBanner(
    s,
    "Tickets, Leave Notices, Leads, Assets, Visitors, Checklists & Mess",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName} · Avg Ticket Rating: ${avgRating}`,
    [],
    11
  );

  s.columns = [
    { width: 16 }, { width: 14 }, { width: 20 }, { width: 12 }, { width: 16 },
    { width: 12 }, { width: 14 }, { width: 28 }, { width: 28 }, { width: 14 }, { width: 10 },
  ];

  // 1. Tickets
  const t1 = s.addRow(["1. Helpdesk Tickets"]);
  s.mergeCells(t1.number, 1, t1.number, 11);
  styleSubHeaderRow(t1, 11);
  const h1 = s.addRow([
    "Code", "Date", "Tenant", "Room", "Category", "Urgency", "Status", "Subject", "Staff Reply", "Resolved", "Rating",
  ]);
  styleHeaderRow(h1, TAB_COLORS.OPS, 11);
  for (const t of data.tickets) {
    const r = s.addRow([
      sanitizeSpreadsheetCell(t.ticketCode),
      safeDate(t.createdAt),
      sanitizeSpreadsheetCell(t.tenantName),
      sanitizeSpreadsheetCell(`${t.roomNumber || "-"}/${t.bedNumber || "-"}`),
      sanitizeSpreadsheetCell(t.category),
      sanitizeSpreadsheetCell(t.urgency),
      sanitizeSpreadsheetCell(t.status),
      sanitizeSpreadsheetCell(t.subject),
      sanitizeSpreadsheetCell(t.staffReply || "—"),
      safeDate(t.resolvedAt),
      t.rating || "—",
    ]);
    applyStatusBadge(r.getCell(7), t.status);
  }
  s.addRow([]);

  // 2. Leave Notices
  const t2 = s.addRow(["2. Leave Notices"]);
  s.mergeCells(t2.number, 1, t2.number, 10);
  styleSubHeaderRow(t2, 10);
  const h2 = s.addRow([
    "Submitted", "Tenant", "Phone", "Room", "Leaving Date", "Notice Days", "Short?", "Status", "Reason", "Staff Note",
  ]);
  styleHeaderRow(h2, TAB_COLORS.OPS, 10);
  for (const l of data.leaveNotices) {
    s.addRow([
      safeDate(l.noticeSubmittedAt),
      sanitizeSpreadsheetCell(l.tenantName),
      sanitizeSpreadsheetCell(l.tenantPhone || "—"),
      sanitizeSpreadsheetCell(`${l.roomNumber}/${l.bedNumber}`),
      safeDate(l.intendedCheckoutDate),
      l.noticeDaysGiven ?? 0,
      l.isShortNotice ? `YES (-${l.shortNoticeDays}d)` : "NO",
      sanitizeSpreadsheetCell(l.status),
      sanitizeSpreadsheetCell(l.reason || "—"),
      sanitizeSpreadsheetCell(l.staffNote || "—"),
    ]);
  }
  s.addRow([]);

  // 3. Leads
  const t3 = s.addRow(["3. Enquiries / Leads"]);
  s.mergeCells(t3.number, 1, t3.number, 8);
  styleSubHeaderRow(t3, 8);
  const h3 = s.addRow(["Date", "Name", "Phone", "Building", "Pref Type", "Budget (₹)", "Status", "Notes"]);
  styleHeaderRow(h3, TAB_COLORS.OPS, 8);
  for (const ld of data.leads) {
    const r = s.addRow([
      safeDate(ld.createdAt),
      sanitizeSpreadsheetCell(ld.name),
      sanitizeSpreadsheetCell(ld.phone),
      sanitizeSpreadsheetCell(ld.buildingName || "—"),
      sanitizeSpreadsheetCell(ld.preferredRoomType),
      paiseToRupees(ld.budgetPaise || 0),
      sanitizeSpreadsheetCell(ld.status),
      sanitizeSpreadsheetCell(ld.notes || "—"),
    ]);
    r.getCell(6).numFmt = CURRENCY_FMT;
  }
  s.addRow([]);

  // 4. Assets
  const t4 = s.addRow(["4. Maintenance & Asset Schedules"]);
  s.mergeCells(t4.number, 1, t4.number, 10);
  styleSubHeaderRow(t4, 10);
  const h4 = s.addRow(["Title", "Category", "Building", "Room", "Interval (d)", "Last Serviced", "Next Due", "Vendor", "Est Cost (₹)", "Notes"]);
  styleHeaderRow(h4, TAB_COLORS.OPS, 10);
  for (const a of data.assets) {
    const r = s.addRow([
      sanitizeSpreadsheetCell(a.title),
      sanitizeSpreadsheetCell(a.category),
      sanitizeSpreadsheetCell(a.buildingName || "—"),
      sanitizeSpreadsheetCell(a.roomNumber || "—"),
      a.intervalDays,
      safeDate(a.lastServicedAt),
      safeDate(a.nextDueAt),
      sanitizeSpreadsheetCell(a.vendorName || "—"),
      paiseToRupees(a.estimatedCostPaise || 0),
      sanitizeSpreadsheetCell(a.notes || "—"),
    ]);
    r.getCell(9).numFmt = CURRENCY_FMT;
  }
  s.addRow([]);

  // 5. Visitors & Overnight Leave Logs
  const t5 = s.addRow(["5. Visitor & Overnight Leave Logs"]);
  s.mergeCells(t5.number, 1, t5.number, 7);
  styleSubHeaderRow(t5, 7);
  const h5 = s.addRow(["Date", "Type", "Tenant / Visitor", "Phone", "Room", "Status", "Purpose"]);
  styleHeaderRow(h5, TAB_COLORS.OPS, 7);
  for (const v of data.visitorLogs || []) {
    s.addRow([
      safeDate(v.createdAt),
      sanitizeSpreadsheetCell(v.kind),
      sanitizeSpreadsheetCell(v.visitorName || v.tenantName || "—"),
      sanitizeSpreadsheetCell(v.visitorPhone || "—"),
      sanitizeSpreadsheetCell(v.roomNumber || "—"),
      sanitizeSpreadsheetCell(v.status),
      sanitizeSpreadsheetCell(v.purpose || "—"),
    ]);
  }
  s.addRow([]);

  // 6. Room Checklists
  const t6 = s.addRow(["6. Move-In / Move-Out Checklists"]);
  s.mergeCells(t6.number, 1, t6.number, 6);
  styleSubHeaderRow(t6, 6);
  const h6 = s.addRow(["Date", "Type", "Tenant", "Room / Bed", "Items Summary", "Recorded By"]);
  styleHeaderRow(h6, TAB_COLORS.OPS, 6);
  for (const cl of data.checklists || []) {
    const summary = (cl.items || []).map((i) => `${i.name}: ${i.condition}`).join(", ");
    s.addRow([
      safeDate(cl.createdAt),
      sanitizeSpreadsheetCell(cl.type),
      sanitizeSpreadsheetCell(cl.tenantName),
      sanitizeSpreadsheetCell(`${cl.roomNumber}/${cl.bedNumber}`),
      sanitizeSpreadsheetCell(summary || "—"),
      sanitizeSpreadsheetCell(cl.recordedBy?.name || "—"),
    ]);
  }
  s.addRow([]);

  // 7. Mess Meal Skips
  const t7 = s.addRow(["7. Mess / Meal Skips"]);
  s.mergeCells(t7.number, 1, t7.number, 5);
  styleSubHeaderRow(t7, 5);
  const h7 = s.addRow(["Date", "Tenant", "Room", "Meal", "Skipped?"]);
  styleHeaderRow(h7, TAB_COLORS.OPS, 5);
  for (const ms of data.mealSkips || []) {
    s.addRow([
      sanitizeSpreadsheetCell(ms.dateKey),
      sanitizeSpreadsheetCell(ms.tenantName),
      sanitizeSpreadsheetCell(ms.roomNumber || "—"),
      sanitizeSpreadsheetCell(ms.mealType),
      ms.skipped ? "YES" : "NO",
    ]);
  }

  s.views = [{ state: "frozen", ySplit: 3 }];
  return s;
}

/**
 * Combined Single-Sheet Master Log — includes onboarding rent & deposit receipts so Inflow matches Summary exactly!
 */
export function buildCombinedFlatSheet(workbook, data, scope) {
  const s = workbook.addWorksheet("Combined Master Log", {
    properties: { tabColor: { argb: TAB_COLORS.COMBINED } },
  });

  addBanner(
    s,
    "Combined Master Data Log (Single Sheet)",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName} · Use Filter on Row 4 — totals update dynamically!`,
    [],
    13
  );

  s.columns = [
    { width: 22 }, { width: 14 }, { width: 11 }, { width: 18 }, { width: 12 },
    { width: 22 }, { width: 18 }, { width: 14 }, { width: 14 }, { width: 14 },
    { width: 15 }, { width: 20 }, { width: 38 },
  ];

  const header = s.addRow([
    "Record Type", "Date", "Month", "Building", "Room / Bed",
    "Person / Party", "Category / Scope", "Status",
    "Inflow (₹)", "Outflow (₹)", "Pending / Due (₹)", "UTR / Ref / Receipt", "Details",
  ]);
  styleHeaderRow(header, TAB_COLORS.COMBINED, 13);
  const start = header.number + 1;

  const pushRow = (arr) => {
    const r = s.addRow(arr);
    for (const c of [9, 10, 11]) r.getCell(c).numFmt = CURRENCY_FMT;
    applyStatusBadge(r.getCell(8), arr[7]);
  };

  for (const sub of data.activeSubscriptions) {
    const out = sub.status === "CLOSED" ? 0 : Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0));
    pushRow([
      "RENT_CYCLE", safeDate(sub.cycleStart), sub.billingMonth, sanitizeSpreadsheetCell(sub.buildingName || "—"),
      sanitizeSpreadsheetCell(`${sub.roomNumber}/${sub.bedNumber}`), sanitizeSpreadsheetCell(sub.tenantId?.name || "Tenant"),
      "RENT", sanitizeSpreadsheetCell(sub.status), 0, 0, paiseToRupees(out), "—",
      `Billed ₹${paiseToRupees(sub.totalAmount)}, Paid ₹${paiseToRupees(sub.paidAmount)}`,
    ]);
  }

  for (const e of data.onboardingRentEntries) {
    pushRow([
      "RENT_PAYMENT", safeDate(e.occurredAt || e.createdAt), e.billingMonth,
      sanitizeSpreadsheetCell(data.buildingMap.get(String(e.buildingId))?.name || "—"),
      sanitizeSpreadsheetCell(e.tenantId?.roomNumber ? `${e.tenantId.roomNumber}/${e.tenantId.bedNumber || "-"}` : "—"),
      sanitizeSpreadsheetCell(e.tenantId?.name || "Tenant"), "ONBOARDING", "APPROVED",
      paiseToRupees(e.amount || 0), 0, 0, sanitizeSpreadsheetCell(e.txRef || "—"),
      sanitizeSpreadsheetCell(e.description || "Initial rent"),
    ]);
  }

  for (const c of data.rentClaims) {
    pushRow([
      "RENT_PAYMENT", safeDate(c.createdAt), c.billingMonth, sanitizeSpreadsheetCell(c.buildingName || "—"),
      sanitizeSpreadsheetCell(`${c.roomNumber}/${c.bedNumber}`), sanitizeSpreadsheetCell(c.tenantName),
      sanitizeSpreadsheetCell(c.paidTo), sanitizeSpreadsheetCell(c.status),
      c.status === "APPROVED" ? paiseToRupees(c.amountPaid) : 0, 0,
      c.status === "PENDING" ? paiseToRupees(c.amountPaid) : 0,
      sanitizeSpreadsheetCell(c.receiptNumber || c.utrNumber || "—"),
      sanitizeSpreadsheetCell(c.rejectionReason || `Rent claim (${c.paidTo})`),
    ]);
  }

  // Deposit receipts (logged separately in Category = DEPOSIT_LIABILITY so not confused with rent profit!)
  for (const d of data.ledgerEntries.filter((x) => x.type === "DEPOSIT_RECEIPT" && x.direction === "CREDIT")) {
    pushRow([
      "DEPOSIT_RECEIPT", safeDate(d.occurredAt || d.createdAt), d.billingMonth,
      sanitizeSpreadsheetCell(data.buildingMap.get(String(d.buildingId))?.name || "—"),
      sanitizeSpreadsheetCell(d.tenantId?.roomNumber ? `${d.tenantId.roomNumber}/${d.tenantId.bedNumber || "-"}` : "—"),
      sanitizeSpreadsheetCell(d.tenantId?.name || "Tenant"), "DEPOSIT_HELD", "HELD",
      paiseToRupees(d.amount || 0), 0, 0, sanitizeSpreadsheetCell(d.txRef || "—"),
      sanitizeSpreadsheetCell(d.description || "Security deposit held (refundable)"),
    ]);
  }

  for (const mr of data.acReadings) {
    for (const a of mr.allocations || []) {
      const pending = a.status !== "PAID" ? paiseToRupees(a.amountPaise || 0) : 0;
      pushRow([
        "AC_BILL_SHARE", safeDate(mr.createdAt), mr.billingMonth, sanitizeSpreadsheetCell(mr.buildingName || "—"),
        sanitizeSpreadsheetCell(`${mr.roomNumber}/${a.bedNumber}`), sanitizeSpreadsheetCell(a.tenantName),
        "AC_ROOM", sanitizeSpreadsheetCell(a.status || "UNPAID"),
        0, 0, pending, sanitizeSpreadsheetCell(a.receiptNumber || "—"),
        `${mr.periodLabel || mr.billingMonth} · ${mr.unitsConsumed}u @ ₹${paiseToRupees(mr.ratePerUnitPaise)}`,
      ]);
    }
  }

  for (const p of data.acPayments) {
    pushRow([
      "AC_PAYMENT", safeDate(p.createdAt), p.billingMonth, sanitizeSpreadsheetCell(p.buildingName || "—"),
      sanitizeSpreadsheetCell(p.roomNumber), sanitizeSpreadsheetCell(p.payerTenantName),
      sanitizeSpreadsheetCell(p.paymentScope), sanitizeSpreadsheetCell(p.status),
      p.status === "APPROVED" ? paiseToRupees(p.amountPaidPaise) : 0, 0,
      p.status === "PENDING" ? paiseToRupees(p.amountPaidPaise) : 0,
      sanitizeSpreadsheetCell(p.receiptNumber || p.utrNumber || "—"),
      `Covers ${(p.coveredShares || []).length} roommate(s)`,
    ]);
  }

  for (const ub of data.utilityBills) {
    pushRow([
      "BUILDING_ELECTRICITY", safeDate(ub.paidAt || ub.createdAt), ub.periodStart, sanitizeSpreadsheetCell(ub.buildingName || "—"),
      "MAIN METER", "DISCOM", sanitizeSpreadsheetCell(ub.billingCycle), sanitizeSpreadsheetCell(ub.status),
      0, ub.status === "PAID" ? paiseToRupees(ub.billAmountPaise) : 0,
      ub.status === "UNPAID" ? paiseToRupees(ub.billAmountPaise) : 0,
      sanitizeSpreadsheetCell(ub.paymentRef || "—"),
      `${ub.periodLabel || `${ub.periodStart}–${ub.periodEnd}`}${ub.totalUnits ? ` · ${ub.totalUnits}u` : ""}`,
    ]);
  }

  for (const e of data.expenses) {
    pushRow([
      "EXPENSE", safeDate(e.createdAt), e.billingMonth, sanitizeSpreadsheetCell(e.buildingName || "—"),
      "—", sanitizeSpreadsheetCell(e.loggedBy?.name || "Staff"), sanitizeSpreadsheetCell(e.category),
      sanitizeSpreadsheetCell(e.approvalStatus), 0,
      e.approvalStatus === "APPROVED" ? paiseToRupees(e.amount) : 0,
      e.approvalStatus === "PENDING" ? paiseToRupees(e.amount) : 0,
      sanitizeSpreadsheetCell(e.paidFrom), sanitizeSpreadsheetCell(e.note),
    ]);
  }

  for (const sal of data.salaries) {
    pushRow([
      "SALARY", safeDate(sal.paidAt), sal.billingMonth,
      sanitizeSpreadsheetCell(data.buildingMap.get(String(sal.buildingId))?.name || "—"),
      "—", sanitizeSpreadsheetCell(sal.staffName), sanitizeSpreadsheetCell(sal.type), "PAID",
      0, paiseToRupees(sal.amountPaise), 0, sanitizeSpreadsheetCell(sal.referenceNumber || sal.paymentMode),
      sanitizeSpreadsheetCell(`${sal.staffRole} ${sal.notes || ""}`.trim()),
    ]);
  }

  for (const t of data.tickets) {
    pushRow([
      "TICKET", safeDate(t.createdAt), t.monthKey,
      sanitizeSpreadsheetCell(data.buildingMap.get(String(t.buildingId))?.name || "—"),
      sanitizeSpreadsheetCell(`${t.roomNumber || "-"}/${t.bedNumber || "-"}`),
      sanitizeSpreadsheetCell(t.tenantName), sanitizeSpreadsheetCell(t.category), sanitizeSpreadsheetCell(t.status),
      0, 0, 0, sanitizeSpreadsheetCell(t.ticketCode), sanitizeSpreadsheetCell(t.subject),
    ]);
  }

  const end = Math.max(start, s.lastRow.number);
  const count = end - start + 1;
  const tot = s.addRow([
    "TOTALS (Filtered)", "", "", "", "", "", "", "",
    subtotalFormula("I", start, end, count),
    subtotalFormula("J", start, end, count),
    subtotalFormula("K", start, end, count),
    "", "",
  ]);
  styleTotalRow(tot, 13);
  for (const c of [9, 10, 11]) tot.getCell(c).numFmt = CURRENCY_FMT;
  freezeAndFilter(s, header.number, end, 13);
  return s;
}
