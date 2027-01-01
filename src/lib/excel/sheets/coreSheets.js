import { getDisplayRentStatus } from "../../billing.js";
import { diffIstDaysInclusive, formatDateDDMMMYYYY } from "../../ist.js";
import { paiseToRupees } from "../../money.js";
import { buildWhatsappUrl } from "../../whatsapp.js";
import { buildFileUrl } from "../dataLoader.js";
import {
  addBanner,
  applyStatusBadge,
  computeTenureDays,
  CURRENCY_FMT,
  expandMonthRange,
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
 * Tab 0: Business Summary — True Owner Dashboard powered by LedgerEntry + Business Health KPIs.
 */
export function buildSummarySheet(workbook, data, scope) {
  const s = workbook.addWorksheet("Business Summary", {
    properties: { tabColor: { argb: TAB_COLORS.SUMMARY } },
  });

  s.columns = [
    { width: 32 }, // A: Label
    { width: 17 }, // B: Amount / Value
    { width: 16 }, // C: Rent Collected / Metric
    { width: 15 }, // D: AC Collected
    { width: 16 }, // E: Elec (Prorated)
    { width: 14 }, // F: Expenses
    { width: 14 }, // G: Salaries
    { width: 17 }, // H: Net Profit / Notes
  ];

  addBanner(
    s,
    "Warden PG — Owner Business Summary",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName} · Generated: ${formatDateDDMMMYYYY(new Date())} (IST)`,
    [],
    8
  );

  // Accurate financial totals (LedgerEntry = Single Source of Truth for Cash In!)
  const rentBilledActive = data.activeSubscriptions.reduce((a, x) => a + Number(x.totalAmount || 0), 0);
  const rentBilledOrphan = data.orphanSubscriptions.reduce((a, x) => a + Number(x.totalAmount || 0), 0);
  const rentCollected = data.netRentCollectedFromLedger;
  const portalRentCollected = data.rentClaims
    .filter((c) => c.status === "APPROVED")
    .reduce((a, x) => a + Number(x.amountPaid || 0), 0);
  const onboardingRentCollected = data.onboardingRentEntries.reduce((a, x) => a + Number(x.amount || 0), 0);
  const rentOutstanding = data.activeSubscriptions
    .filter((x) => x.status !== "CLOSED")
    .reduce((a, x) => a + Math.max(0, Number(x.totalAmount || 0) - Number(x.paidAmount || 0)), 0);

  const acBilled = data.acReadings
    .filter((r) => ["SENT", "PARTIALLY_PAID", "PAID"].includes(r.status))
    .reduce((a, x) => a + Number(x.totalBillPaise || 0), 0);
  const acClaimsApproved = data.acPayments
    .filter((p) => p.status === "APPROVED")
    .reduce((a, x) => a + Number(x.amountPaidPaise || 0), 0);
  const acCollected = Math.max(acClaimsApproved, data.netAcCollectedFromLedger ?? acClaimsApproved);
  const acPending = Math.max(0, acBilled - acCollected);

  const utilTotal = data.utilityBills.reduce((a, x) => a + Number(x.billAmountPaise || 0), 0);
  const utilPaid = data.utilityBills
    .filter((b) => b.status === "PAID")
    .reduce((a, x) => a + Number(x.billAmountPaise || 0), 0);
  const utilUnpaid = utilTotal - utilPaid;

  const expApproved = data.expenses
    .filter((e) => e.approvalStatus === "APPROVED")
    .reduce((a, x) => a + Number(x.amount || 0), 0);
  const salariesTotal = data.salaries.reduce((a, x) => a + Number(x.amountPaise || 0), 0);

  // Reconcile Deposits Held across active tenants straight from LedgerEntry
  let depositsHeld = 0;
  for (const t of data.tenants) {
    if (t.status !== "ACTIVE" || t.isDeleted) continue;
    const tid = String(t._id);
    if (data.tenantDepositHasLedger.has(tid)) {
      depositsHeld += data.tenantDepositHeld.get(tid) || 0;
    } else if (t.depositStatus === "HELD") {
      depositsHeld += Number(t.securityDeposit || 0);
    }
  }

  // Occupancy & Growth KPIs
  const totalBeds = data.beds.length;
  const occupiedBeds = data.beds.filter((b) => b.status === "OCCUPIED").length;
  const vacantBeds = data.beds.filter((b) => b.status === "VACANT").length;
  const occupancyPct = totalBeds > 0 ? occupiedBeds / totalBeds : 0;
  const potentialMonthlyRent = data.beds.reduce((a, b) => a + Number(b.baseRent || 0), 0);
  const activeTenantsList = data.tenants.filter((t) => t.status === "ACTIVE" && !t.isDeleted);
  const bookedMonthlyRent = activeTenantsList.reduce((a, t) => a + Number(t.monthlyRent || 0), 0);
  const vacancyLossMonthly = Math.max(0, potentialMonthlyRent - bookedMonthlyRent);
  const avgRentPerBed = occupiedBeds > 0 ? Math.round(bookedMonthlyRent / occupiedBeds) : 0;
  const cashProfit = rentCollected + acCollected - (utilTotal + expApproved + salariesTotal);
  const healthLabel =
    occupancyPct >= 0.8 && cashProfit >= 0
      ? "HEALTHY"
      : occupancyPct < 0.5
        ? "CRITICAL"
        : "NEEDS ATTENTION";

  // Top Business Health Verdict Banner
  const verdictRow = s.addRow([
    `Business Health: ${healthLabel}`,
    occupancyPct,
    `Cash Profit: ₹${paiseToRupees(cashProfit).toLocaleString("en-IN")}`,
    "",
    `Pending to Collect: ₹${paiseToRupees(rentOutstanding + acPending).toLocaleString("en-IN")}`,
    "",
    `Vacancy Loss: ₹${paiseToRupees(vacancyLossMonthly).toLocaleString("en-IN")}/mo`,
    "",
  ]);
  s.mergeCells(verdictRow.number, 3, verdictRow.number, 4);
  s.mergeCells(verdictRow.number, 5, verdictRow.number, 6);
  s.mergeCells(verdictRow.number, 7, verdictRow.number, 8);
  verdictRow.height = 26;
  for (let c = 1; c <= 8; c += 1) {
    verdictRow.getCell(c).font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
    verdictRow.getCell(c).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb:
          healthLabel === "HEALTHY"
            ? "FFDCFCE7"
            : healthLabel === "CRITICAL"
              ? "FFFEE2E2"
              : "FFFEF3C7",
      },
    };
    verdictRow.getCell(c).alignment = { vertical: "middle", horizontal: "center" };
  }
  verdictRow.getCell(2).numFmt = PCT_FMT;
  s.addRow([]);

  // Section A — Cash Flow & True Profitability
  const secA = s.addRow(["Section A — Cash Flow & True Profitability", "Amount (₹)", "Details"]);
  s.mergeCells(secA.number, 3, secA.number, 8);
  styleHeaderRow(secA, TAB_COLORS.SUMMARY, 8);

  const aStart = secA.number + 1;
  const rowsA = [
    ["Rent Billed (Active Tenants)", paiseToRupees(rentBilledActive), `${data.activeSubscriptions.length} active cycle(s)`],
    ["Rent Collected (All Sources)", paiseToRupees(rentCollected), `Onboarding / Direct: ₹${paiseToRupees(onboardingRentCollected)} · Portal Claims: ₹${paiseToRupees(portalRentCollected)}`],
    ["Rent Still Pending (Receivable)", paiseToRupees(rentOutstanding), "Active tenants — see 'Who Owes Money' tab"],
    ["AC Electricity Billed (Rooms)", paiseToRupees(acBilled), `${data.acReadings.length} AC reading(s)`],
    ["AC Electricity Collected", paiseToRupees(acCollected), `${data.acPayments.filter((p) => p.status === "APPROVED").length} approved payment(s)`],
    ["AC Electricity Pending", paiseToRupees(acPending), "Unpaid or pending approval"],
    ["Building Main Meter Bills (Internal)", paiseToRupees(utilTotal), `Paid: ₹${paiseToRupees(utilPaid)} · Unpaid: ₹${paiseToRupees(utilUnpaid)}`],
    ["PG Absorbed Electricity", { formula: `B${aStart + 6}-B${aStart + 4}` }, "Main DISCOM bill minus AC collected from tenants"],
    ["Approved Property Expenses", paiseToRupees(expApproved), `${data.expenses.filter((e) => e.approvalStatus === "APPROVED").length} approved expense(s)`],
    ["Staff Salaries & Advances", paiseToRupees(salariesTotal), `${data.salaries.length} payout(s)`],
    ["True Cash Profit (Collected − Outflow)", { formula: `(B${aStart + 1}+B${aStart + 4})-(B${aStart + 6}+B${aStart + 8}+B${aStart + 9})` }, "Actual money in minus actual bills/expenses/salaries"],
    ["Projected Profit (If All Dues Collected)", { formula: `B${aStart + 10}+B${aStart + 2}+B${aStart + 5}` }, "True Cash Profit + Pending Rent + Pending AC"],
    ["Security Deposits Held (Refundable)", paiseToRupees(depositsHeld), "Reconciled from immutable Ledger (not profit)"],
  ];
  if (rentBilledOrphan > 0) {
    rowsA.push(["Deleted-Tenant Archived Cycles", paiseToRupees(rentBilledOrphan), `${data.orphanSubscriptions.length} orphaned cycle(s) excluded from active totals`]);
  }

  for (let i = 0; i < rowsA.length; i += 1) {
    const r = s.addRow(rowsA[i]);
    s.mergeCells(r.number, 3, r.number, 8);
    r.height = 20;
    r.getCell(2).numFmt = CURRENCY_FMT;
    r.getCell(3).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    if (i === 10 || i === 11) {
      styleTotalRow(r, 8);
      const val = i === 10 ? cashProfit : cashProfit + rentOutstanding + acPending;
      r.getCell(2).font = {
        bold: true,
        color: { argb: val >= 0 ? "FF166534" : "FF991B1B" },
      };
    }
  }
  s.addRow([]);

  // Section B — Business Growth & Occupancy KPIs
  const secB = s.addRow(["Section B — Business Health & Growth KPIs", "Value", "What This Means for You"]);
  s.mergeCells(secB.number, 3, secB.number, 8);
  styleHeaderRow(secB, TAB_COLORS.TENANTS, 8);

  // Precompute active months count so Break-Even Beds normalizes multi-month outflow to a monthly average
  const preMonths = new Set();
  data.activeSubscriptions.forEach((x) => x.billingMonth && preMonths.add(x.billingMonth));
  data.ledgerEntries.forEach((x) => x.billingMonth && preMonths.add(x.billingMonth));
  data.acPayments.forEach((x) => x.billingMonth && preMonths.add(x.billingMonth));
  data.expenses.forEach((x) => x.billingMonth && preMonths.add(x.billingMonth));
  data.salaries.forEach((x) => x.billingMonth && preMonths.add(x.billingMonth));
  for (const ub of data.utilityBills) {
    for (const mk of expandMonthRange(ub.periodStart, ub.periodEnd)) preMonths.add(mk);
  }
  const avgMonthlyOutflow = Math.round((utilTotal + expApproved + salariesTotal) / Math.max(1, preMonths.size));
  const missingKycCount = activeTenantsList.filter((t) => !t.kycIdMasked).length;
  const kpiRows = [
    ["Occupancy Rate", occupancyPct, `${occupiedBeds} occupied of ${totalBeds} beds (${vacantBeds} empty)`, PCT_FMT],
    ["100% Full Potential Rent / Month", paiseToRupees(potentialMonthlyRent), "Monthly rent if every bed is filled", CURRENCY_FMT],
    ["Current Booked Rent / Month", paiseToRupees(bookedMonthlyRent), `Average ${avgRentPerBed > 0 ? `₹${paiseToRupees(avgRentPerBed).toLocaleString("en-IN")}` : "₹0"} per occupied bed`, CURRENCY_FMT],
    ["Monthly Revenue Lost to Empty Beds", paiseToRupees(vacancyLossMonthly), "Fill vacant beds to capture this monthly income", CURRENCY_FMT],
    ["Rent Collection Rate", rentBilledActive > 0 ? rentCollected / rentBilledActive : 0, "Share of active rent billed already collected", PCT_FMT],
    ["AC Bill Collection Rate", acBilled > 0 ? acCollected / acBilled : 0, "Share of room AC bills already paid", PCT_FMT],
    ["DISCOM Recovery via AC Rooms", utilTotal > 0 ? acCollected / utilTotal : 0, "How much of the main electricity bill AC rooms covered", PCT_FMT],
    ["Approx. Break-Even Beds Needed", avgRentPerBed > 0 ? Math.ceil(avgMonthlyOutflow / avgRentPerBed) : 0, "Beds needed per month to cover average monthly utility + expenses + salaries", "0"],
  ];
  for (const [lbl, val, note, fmt] of kpiRows) {
    const r = s.addRow([lbl, val, note]);
    s.mergeCells(r.number, 3, r.number, 8);
    r.height = 20;
    r.getCell(2).numFmt = fmt;
    r.getCell(2).font = { bold: true };
    r.getCell(3).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  }
  s.addRow([]);

  // Section C — Action Needed Right Now
  const secC = s.addRow(["Section C — Action Needed Right Now", "Count", "Where to Act"]);
  s.mergeCells(secC.number, 3, secC.number, 8);
  styleHeaderRow(secC, TAB_COLORS.OPS, 8);

  const actionRows = [
    ["Pending Rent Payment Proofs", data.rentClaims.filter((c) => c.status === "PENDING").length, "Owner → Billing"],
    ["Pending AC Payment Proofs", data.acPayments.filter((p) => p.status === "PENDING").length, "Owner → Electricity → AC Payments"],
    ["Unpaid Building DISCOM Bills", data.utilityBills.filter((b) => b.status === "UNPAID").length, "Owner → Electricity → Building Bills"],
    ["Active Tenants Missing KYC ID", missingKycCount, "See 'Tenants Master' tab"],
    ["Open Helpdesk Tickets", data.tickets.filter((t) => ["OPEN", "IN_PROGRESS", "REOPENED"].includes(t.status)).length, "Owner → Helpdesk"],
    ["Active Leave Notices", data.leaveNotices.filter((l) => ["PENDING", "ACKNOWLEDGED"].includes(l.status)).length, "Owner → Leave Notices"],
    ["Open Enquiries / Leads", data.leads.filter((l) => ["NEW", "FOLLOW_UP", "VISITED"].includes(l.status)).length, "Owner → Operations Hub → Leads"],
  ];
  for (const [lbl, cnt, where] of actionRows) {
    const r = s.addRow([lbl, cnt, where]);
    s.mergeCells(r.number, 3, r.number, 8);
    r.height = 20;
    r.getCell(2).alignment = { vertical: "middle", horizontal: "center" };
    r.getCell(3).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    if (cnt > 0 && lbl !== "Open Enquiries / Leads") {
      applyStatusBadge(r.getCell(2), "PENDING");
    }
  }
  s.addRow([]);

  // Section D — Clean Prorated Month-wise Profit Table
  const proratedUtilByMonth = new Map();
  const monthsSet = new Set();
  data.activeSubscriptions.forEach((x) => monthsSet.add(x.billingMonth));
  data.ledgerEntries.forEach((x) => x.billingMonth && monthsSet.add(x.billingMonth));
  data.acPayments.forEach((x) => monthsSet.add(x.billingMonth));
  data.expenses.forEach((x) => monthsSet.add(x.billingMonth));
  data.salaries.forEach((x) => monthsSet.add(x.billingMonth));
  for (const ub of data.utilityBills) {
    const covered = expandMonthRange(ub.periodStart, ub.periodEnd);
    const perMonth = covered.length > 0 ? Math.round(Number(ub.billAmountPaise || 0) / covered.length) : Number(ub.billAmountPaise || 0);
    for (const mk of covered) {
      monthsSet.add(mk);
      proratedUtilByMonth.set(mk, (proratedUtilByMonth.get(mk) || 0) + perMonth);
    }
  }
  const months = Array.from(monthsSet).filter(Boolean).sort();

  const secD = s.addRow([
    "Section D — Month-wise Profit*",
    "Rent Billed",
    "Rent Collected",
    "AC Collected",
    "Main Elec (Avg)",
    "Expenses",
    "Salaries",
    "Net Profit",
  ]);
  styleHeaderRow(secD, TAB_COLORS.SUMMARY, 8);
  const dStart = secD.number + 1;

  const ledgerTypeById = data.ledgerTypeById || new Map(data.ledgerEntries.map((e) => [String(e._id), e.type]));
  for (const mk of months) {
    const rb = data.activeSubscriptions.filter((x) => x.billingMonth === mk).reduce((a, x) => a + Number(x.totalAmount || 0), 0);
    const rc = Math.max(
      0,
      data.ledgerEntries
        .filter((x) => x.billingMonth === mk)
        .reduce((a, x) => {
          if (x.type === "RENT_COLLECTION" && x.direction === "CREDIT") return a + Number(x.amount || 0);
          if (x.type === "REVERSAL" && x.direction === "DEBIT") {
            const origType = x.reversalOfEntryId ? ledgerTypeById.get(String(x.reversalOfEntryId)) : null;
            if (origType === "RENT_COLLECTION" || (!origType && /rent/i.test(x.description || ""))) {
              return a - Number(x.amount || 0);
            }
          }
          return a;
        }, 0)
    );
    const acClaimsM = data.acPayments.filter((x) => x.billingMonth === mk && x.status === "APPROVED").reduce((a, x) => a + Number(x.amountPaidPaise || 0), 0);
    const acLedgerM = Math.max(
      0,
      data.ledgerEntries
        .filter((x) => x.billingMonth === mk)
        .reduce((a, x) => {
          if (x.type === "ELECTRICITY_COLLECTION" && x.direction === "CREDIT") return a + Number(x.amount || 0);
          if (x.type === "REVERSAL" && x.direction === "DEBIT") {
            const origType = x.reversalOfEntryId ? ledgerTypeById.get(String(x.reversalOfEntryId)) : null;
            if (origType === "ELECTRICITY_COLLECTION" || (!origType && /electricity|ac /i.test(x.description || ""))) {
              return a - Number(x.amount || 0);
            }
          }
          return a;
        }, 0)
    );
    const ac = Math.max(acClaimsM, acLedgerM);
    const ue = proratedUtilByMonth.get(mk) || 0;
    const ex = data.expenses.filter((x) => x.billingMonth === mk && x.approvalStatus === "APPROVED").reduce((a, x) => a + Number(x.amount || 0), 0);
    const sa = data.salaries.filter((x) => x.billingMonth === mk).reduce((a, x) => a + Number(x.amountPaise || 0), 0);
    const rn = s.lastRow.number + 1;
    const r = s.addRow([
      mk,
      paiseToRupees(rb),
      paiseToRupees(rc),
      paiseToRupees(ac),
      paiseToRupees(ue),
      paiseToRupees(ex),
      paiseToRupees(sa),
      { formula: `(C${rn}+D${rn})-(E${rn}+F${rn}+G${rn})` },
    ]);
    for (let c = 2; c <= 8; c += 1) r.getCell(c).numFmt = CURRENCY_FMT;
  }

  const dEnd = Math.max(dStart, s.lastRow.number);
  const dTot = s.addRow([
    "TOTAL",
    sumFormula("B", dStart, dEnd, months.length),
    sumFormula("C", dStart, dEnd, months.length),
    sumFormula("D", dStart, dEnd, months.length),
    sumFormula("E", dStart, dEnd, months.length),
    sumFormula("F", dStart, dEnd, months.length),
    sumFormula("G", dStart, dEnd, months.length),
    sumFormula("H", dStart, dEnd, months.length),
  ]);
  styleTotalRow(dTot, 8);
  for (let c = 2; c <= 8; c += 1) dTot.getCell(c).numFmt = CURRENCY_FMT;

  const noteRow = s.addRow(["*Multi-month electricity bills are spread evenly across the covered months so no single month looks artificially unprofitable."]);
  s.mergeCells(noteRow.number, 1, noteRow.number, 8);
  noteRow.getCell(1).font = { italic: true, size: 9, color: { argb: "FF64748B" } };

  s.views = [{ state: "frozen", ySplit: 3 }];
  return s;
}

/**
 * Tab 1: Who Owes Money — Daily Owner calling sheet with clickable WhatsApp links!
 */
export function buildWhoOwesSheet(workbook, data, scope) {
  const s = workbook.addWorksheet("Who Owes Money", {
    properties: { tabColor: { argb: TAB_COLORS.ACTION } },
  });

  const debtors = [];
  for (const t of data.tenants) {
    if (t.status !== "ACTIVE" || t.isDeleted) continue;
    const tid = String(t._id);
    const rentDue = data.tenantRentDue.get(tid) || 0;
    const acDue = data.tenantAcDue.get(tid) || 0;
    const rentPendingProof = data.tenantRentPendingClaims?.get(tid) || 0;
    const acPendingProof = data.tenantAcPendingVerification?.get(tid) || 0;
    const pendingProofTotal = rentPendingProof + acPendingProof;
    const totalDue = rentDue + acDue + acPendingProof;
    if (totalDue <= 0) continue;

    const oldestDue = data.tenantOldestDue.get(tid) || null;
    const daysOverdue =
      oldestDue && new Date(oldestDue) < new Date()
        ? Math.max(0, diffIstDaysInclusive(oldestDue, new Date()) - 1)
        : 0;
    debtors.push({
      t,
      rentDue,
      acDue,
      acPendingProof,
      rentPendingProof,
      pendingProofTotal,
      totalDue,
      oldestDue,
      daysOverdue,
    });
  }
  debtors.sort((a, b) => b.totalDue - a.totalDue);

  const totalReceivable = debtors.reduce((a, d) => a + d.totalDue, 0);
  addBanner(
    s,
    "Who Owes Money — Action & Follow-Up List",
    `Active tenants with unpaid Rent and/or AC Bills · ${scope.scopeLabel} · Sorted highest due first`,
    [
      { label: "Tenants Pending", value: debtors.length },
      { label: "Total Pending", value: paiseToRupees(totalReceivable), currency: true },
    ],
    11
  );

  s.columns = [
    { width: 12 }, { width: 22 }, { width: 15 }, { width: 18 }, { width: 12 },
    { width: 15 }, { width: 15 }, { width: 16 }, { width: 15 }, { width: 14 }, { width: 18 },
  ];

  const header = s.addRow([
    "Priority", "Tenant Name", "Mobile", "Building", "Room / Bed",
    "Rent Pending (₹)", "AC Unpaid (₹)", "Total Due (₹)", "Proof Pending?", "Days Overdue", "WhatsApp Reminder",
  ]);
  styleHeaderRow(header, TAB_COLORS.ACTION, 11);
  const start = header.number + 1;

  for (const d of debtors) {
    const priority =
      d.pendingProofTotal > 0
        ? "REVIEW"
        : d.daysOverdue > 7 || d.totalDue >= 1000000
          ? "HIGH"
          : d.daysOverdue > 0
            ? "MEDIUM"
            : "NORMAL";
    const proofText =
      d.pendingProofTotal > 0
        ? `YES (₹${paiseToRupees(d.pendingProofTotal).toLocaleString("en-IN")})`
        : "NO";
    const waUrl =
      d.pendingProofTotal > 0
        ? ""
        : buildWhatsappUrl(
            d.t.phone,
            `Hi ${d.t.name}, friendly reminder from ${d.t.buildingName || "Warden PG"}: your pending balance is ₹${paiseToRupees(d.totalDue).toLocaleString("en-IN")} (Rent: ₹${paiseToRupees(d.rentDue)}, AC Bill: ₹${paiseToRupees(d.acDue)}). Please pay via the Warden PG portal.`
          );
    const rn = s.lastRow.number + 1;
    const r = s.addRow([
      priority,
      sanitizeSpreadsheetCell(d.t.name),
      sanitizeSpreadsheetCell(d.t.phone || "—"),
      sanitizeSpreadsheetCell(d.t.buildingName || "—"),
      sanitizeSpreadsheetCell(`${d.t.roomNumber || "-"}/${d.t.bedNumber || "-"}`),
      paiseToRupees(d.rentDue),
      paiseToRupees(d.acDue + d.acPendingProof),
      { formula: `F${rn}+G${rn}` },
      proofText,
      d.daysOverdue,
      d.pendingProofTotal > 0 ? "Review Proof First" : makeHyperlinkCell("Send WhatsApp", waUrl),
    ]);
    applyStatusBadge(
      r.getCell(1),
      priority === "REVIEW" ? "PENDING_PROOF" : priority === "HIGH" ? "OVERDUE" : priority === "MEDIUM" ? "PENDING" : "DUE"
    );
    if (d.pendingProofTotal > 0) applyStatusBadge(r.getCell(9), "PENDING_PROOF");
    for (const c of [6, 7, 8]) r.getCell(c).numFmt = CURRENCY_FMT;
    if (waUrl) r.getCell(11).font = { color: { argb: "FF166534" }, underline: true, bold: true };
  }

  const end = Math.max(start, s.lastRow.number);
  const tot = s.addRow([
    "TOTAL", `${debtors.length} tenant(s)`, "", "", "",
    subtotalFormula("F", start, end, debtors.length),
    subtotalFormula("G", start, end, debtors.length),
    subtotalFormula("H", start, end, debtors.length),
    "", "", "",
  ]);
  styleTotalRow(tot, 11);
  for (const c of [6, 7, 8]) tot.getCell(c).numFmt = CURRENCY_FMT;
  freezeAndFilter(s, header.number, end, 11);
  return s;
}

/**
 * Tenants Master tab — reconciled deposit status from Ledger + KYC missing warning!
 */
export function buildTenantsSheet(workbook, data) {
  const s = workbook.addWorksheet("Tenants Master", {
    properties: { tabColor: { argb: TAB_COLORS.TENANTS } },
  });

  const activeCount = data.tenants.filter((t) => t.status === "ACTIVE" && !t.isDeleted).length;
  addBanner(
    s,
    "Tenants Master Directory (All Fields)",
    `Building: ${data.selectedBuildingName} · Includes Active & Checked-Out · Generated: ${formatDateDDMMMYYYY(new Date())} (IST)`,
    [
      { label: "Total Records", value: data.tenants.length },
      { label: "Active Tenants", value: activeCount },
      { label: "Checked Out", value: data.tenants.length - activeCount },
    ],
    12
  );

  s.columns = [
    { width: 24 }, { width: 22 }, { width: 13 }, { width: 18 }, { width: 10 }, { width: 8 },
    { width: 11 }, { width: 11 }, { width: 14 }, { width: 24 }, { width: 16 },
    { width: 20 }, { width: 14 }, { width: 32 },
    { width: 16 }, { width: 14 }, { width: 13 }, { width: 16 },
    { width: 14 }, { width: 14 }, { width: 12 }, { width: 18 },
    { width: 15 }, { width: 15 }, { width: 16 }, { width: 16 }, { width: 14 }, { width: 12 },
    { width: 16 }, { width: 13 }, { width: 24 },
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 16 }, { width: 11 },
  ];

  const header = s.addRow([
    "Tenant ID", "Full Name", "Status", "Building", "Room No", "Bed No",
    "Room Type", "Sharing", "Mobile", "Email", "Occupation",
    "Guardian Name", "Guardian Phone", "Permanent Address",
    "KYC ID (Masked)", "Police Status", "Missing KYC?", "Agreement Accepted",
    "Joining Date", "Checkout Date", "Tenure (Days)", "Billing Cycle",
    "Monthly Rent (₹)", "Deposit Agreed (₹)", "Deposit Held (Ledger ₹)", "Deposit Status", "Deposit Date", "Deposit Mode",
    "Deposit Ref", "Received By", "Deposit Terms",
    "Rent Due (₹)", "AC Due (₹)", "Total Paid So Far (₹)", "Active Leave Date", "Deleted?",
  ]);
  styleHeaderRow(header, TAB_COLORS.TENANTS, 36);
  const start = header.number + 1;

  for (const t of data.tenants) {
    const tid = String(t._id);
    const bed = t.currentBedId ? data.bedMap.get(String(t.currentBedId)) : null;
    const leaveDate = data.activeLeaveByTenant.get(tid);
    const ledgerHeld = data.tenantDepositHasLedger.has(tid)
      ? data.tenantDepositHeld.get(tid) || 0
      : t.depositStatus === "HELD"
        ? Number(t.securityDeposit || 0)
        : 0;
    const reconciledDepositStatus =
      ledgerHeld > 0
        ? "HELD"
        : t.depositStatus && t.depositStatus !== "NOT_APPLICABLE"
          ? t.depositStatus
          : Number(t.securityDeposit || 0) > 0
            ? "PENDING_COLLECTION"
            : "NOT_APPLICABLE";
    const missingKyc = !t.kycIdMasked ? "YES" : "NO";

    const r = s.addRow([
      tid,
      sanitizeSpreadsheetCell(t.name),
      sanitizeSpreadsheetCell(t.status),
      sanitizeSpreadsheetCell(t.buildingName || data.buildingMap.get(String(t.currentBuildingId))?.name || "—"),
      sanitizeSpreadsheetCell(t.roomNumber || "—"),
      sanitizeSpreadsheetCell(t.bedNumber || "—"),
      sanitizeSpreadsheetCell(bed?.roomType || "—"),
      sanitizeSpreadsheetCell(bed?.sharingType || "—"),
      sanitizeSpreadsheetCell(t.phone || "—"),
      sanitizeSpreadsheetCell(t.email || "—"),
      sanitizeSpreadsheetCell(t.occupation || "—"),
      sanitizeSpreadsheetCell(t.guardianName || "—"),
      sanitizeSpreadsheetCell(t.guardianPhone || "—"),
      sanitizeSpreadsheetCell(t.permanentAddress || "—"),
      sanitizeSpreadsheetCell(t.kycIdMasked || "—"),
      sanitizeSpreadsheetCell(t.policeVerificationStatus || "PENDING"),
      missingKyc,
      safeDate(t.agreementAcceptedAt),
      safeDate(t.joiningDate),
      safeDate(t.checkoutDate),
      computeTenureDays(t.joiningDate, t.checkoutDate),
      sanitizeSpreadsheetCell(t.billingCycleType || "FIXED_FIRST"),
      paiseToRupees(t.monthlyRent || 0),
      paiseToRupees(t.securityDeposit || 0),
      paiseToRupees(ledgerHeld),
      reconciledDepositStatus,
      safeDate(t.depositCollectedAt),
      sanitizeSpreadsheetCell(t.depositPaymentMode || "—"),
      sanitizeSpreadsheetCell(t.depositPaymentRef || "—"),
      sanitizeSpreadsheetCell(t.depositReceivedBy || "—"),
      sanitizeSpreadsheetCell(t.depositTerms || "—"),
      paiseToRupees(data.tenantRentDue.get(tid) || 0),
      paiseToRupees(data.tenantAcDue.get(tid) || 0),
      paiseToRupees(data.tenantRentPaid.get(tid) || 0),
      safeDate(leaveDate),
      t.isDeleted ? "YES" : "NO",
    ]);
    for (const c of [23, 24, 25, 32, 33, 34]) r.getCell(c).numFmt = CURRENCY_FMT;
    if (missingKyc === "YES") applyStatusBadge(r.getCell(17), "FLAGGED");
    applyStatusBadge(r.getCell(26), reconciledDepositStatus);
  }

  const end = Math.max(start, s.lastRow.number);
  const tot = s.addRow([
    "TOTALS (Filtered)", `${data.tenants.length} row(s)`, "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "",
    subtotalFormula("W", start, end, data.tenants.length),
    subtotalFormula("X", start, end, data.tenants.length),
    subtotalFormula("Y", start, end, data.tenants.length),
    "", "", "", "", "", "",
    subtotalFormula("AF", start, end, data.tenants.length),
    subtotalFormula("AG", start, end, data.tenants.length),
    subtotalFormula("AH", start, end, data.tenants.length),
    "", "",
  ]);
  styleTotalRow(tot, 36);
  for (const c of [23, 24, 25, 32, 33, 34]) tot.getCell(c).numFmt = CURRENCY_FMT;
  freezeAndFilter(s, header.number, end, 36);
  return s;
}

/**
 * Building Electricity (Internal DISCOM Bills — prorated month-wise comparison).
 */
export function buildBuildingElectricitySheet(workbook, data, scope) {
  const s = workbook.addWorksheet("Building Electricity", {
    properties: { tabColor: { argb: TAB_COLORS.ELECTRICITY } },
  });

  const totalPaise = data.utilityBills.reduce((a, b) => a + Number(b.billAmountPaise || 0), 0);
  const paidPaise = data.utilityBills.filter((b) => b.status === "PAID").reduce((a, b) => a + Number(b.billAmountPaise || 0), 0);
  addBanner(
    s,
    "Building Electricity Bills (Internal Owner Tracking)",
    `Scope: ${scope.scopeLabel} · Building: ${data.selectedBuildingName} · Hidden from tenants`,
    [
      { label: "Total Bills", value: data.utilityBills.length },
      { label: "Total Amount", value: paiseToRupees(totalPaise), currency: true },
      { label: "Paid", value: paiseToRupees(paidPaise), currency: true },
      { label: "Unpaid", value: paiseToRupees(totalPaise - paidPaise), currency: true },
    ],
    15
  );

  s.columns = [
    { width: 20 }, { width: 15 }, { width: 12 }, { width: 12 }, { width: 16 },
    { width: 14 }, { width: 16 }, { width: 14 }, { width: 14 }, { width: 12 },
    { width: 14 }, { width: 18 }, { width: 18 }, { width: 26 }, { width: 14 },
  ];

  const header = s.addRow([
    "Building", "Cycle Type", "Start Month", "End Month", "Period Label",
    "Total Units", "Bill Amount (₹)", "Eff. ₹/Unit", "Due Date", "Status",
    "Paid Date", "Payment Ref", "Recorded By", "Notes", "Bill File",
  ]);
  styleHeaderRow(header, TAB_COLORS.ELECTRICITY, 15);
  const start = header.number + 1;

  for (const b of data.utilityBills) {
    const rn = s.lastRow.number + 1;
    const url = buildFileUrl(data.baseUrl, "utility-bills", b._id, b.cloudinaryUrl, b.localPhotoPath);
    const coveredCount = expandMonthRange(b.periodStart, b.periodEnd).length;
    const r = s.addRow([
      sanitizeSpreadsheetCell(b.buildingName || "—"),
      sanitizeSpreadsheetCell(coveredCount === 1 ? "Monthly (1M)" : `${coveredCount} Months`),
      sanitizeSpreadsheetCell(b.periodStart),
      sanitizeSpreadsheetCell(b.periodEnd),
      sanitizeSpreadsheetCell(b.periodLabel || `${b.periodStart}–${b.periodEnd}`),
      b.totalUnits ?? "",
      paiseToRupees(b.billAmountPaise || 0),
      b.totalUnits > 0 ? { formula: `G${rn}/F${rn}` } : "—",
      safeDate(b.dueDate),
      sanitizeSpreadsheetCell(b.status),
      safeDate(b.paidAt),
      sanitizeSpreadsheetCell(b.paymentRef || "—"),
      sanitizeSpreadsheetCell(b.recordedBy?.name || "—"),
      sanitizeSpreadsheetCell(b.notes || "—"),
      makeHyperlinkCell("View Bill", url),
    ]);
    r.getCell(7).numFmt = CURRENCY_FMT;
    if (b.totalUnits > 0) r.getCell(8).numFmt = CURRENCY_FMT;
    applyStatusBadge(r.getCell(10), b.status);
    if (url !== "—") r.getCell(15).font = { color: { argb: "FF2563EB" }, underline: true };
  }

  const end = Math.max(start, s.lastRow.number);
  const tot = s.addRow([
    "TOTAL (Filtered)", "", "", "", "",
    subtotalFormula("F", start, end, data.utilityBills.length),
    subtotalFormula("G", start, end, data.utilityBills.length),
    "", "", "", "", "", "", "", "",
  ]);
  styleTotalRow(tot, 15);
  tot.getCell(7).numFmt = CURRENCY_FMT;

  const paidRow = s.addRow([
    "PAID TOTAL", "", "", "", "", "",
    sumIfFormula("J", "PAID", "G", start, end, data.utilityBills.length),
  ]);
  paidRow.getCell(7).numFmt = CURRENCY_FMT;
  const unpaidRow = s.addRow([
    "UNPAID TOTAL", "", "", "", "", "",
    sumIfFormula("J", "UNPAID", "G", start, end, data.utilityBills.length),
  ]);
  unpaidRow.getCell(7).numFmt = CURRENCY_FMT;

  s.addRow([]);
  const cmpTitle = s.addRow(["Month-wise Comparison (Prorated Main Bill vs. AC Rooms Collected)"]);
  s.mergeCells(cmpTitle.number, 1, cmpTitle.number, 7);
  styleSubHeaderRow(cmpTitle, 7);
  const cmpHeader = s.addRow([
    "Month", "Main Bill (Prorated ₹)", "AC Billed (₹)", "AC Collected (₹)", "PG Absorbed (₹)", "Recovery %", "Cost / Occ. Bed",
  ]);
  styleHeaderRow(cmpHeader, TAB_COLORS.ELECTRICITY, 7);

  const proratedMap = new Map();
  const monthsSet = new Set();
  for (const ub of data.utilityBills) {
    const covered = expandMonthRange(ub.periodStart, ub.periodEnd);
    const perM = covered.length > 0 ? Math.round(Number(ub.billAmountPaise || 0) / covered.length) : Number(ub.billAmountPaise || 0);
    for (const mk of covered) {
      monthsSet.add(mk);
      proratedMap.set(mk, (proratedMap.get(mk) || 0) + perM);
    }
  }
  data.acReadings.forEach((r) => monthsSet.add(r.billingMonth));
  data.acPayments.forEach((p) => monthsSet.add(p.billingMonth));
  const months = Array.from(monthsSet).filter(Boolean).sort();
  const occCount = Math.max(1, data.beds.filter((b) => b.status === "OCCUPIED").length);

  const cStart = cmpHeader.number + 1;
  for (const mk of months) {
    const main = proratedMap.get(mk) || 0;
    const acB = data.acReadings.filter((r) => r.billingMonth === mk).reduce((a, x) => a + Number(x.totalBillPaise || 0), 0);
    const acC = data.acPayments.filter((p) => p.billingMonth === mk && p.status === "APPROVED").reduce((a, x) => a + Number(x.amountPaidPaise || 0), 0);
    const rn = s.lastRow.number + 1;
    const r = s.addRow([
      mk,
      paiseToRupees(main),
      paiseToRupees(acB),
      paiseToRupees(acC),
      { formula: `B${rn}-D${rn}` },
      main > 0 ? { formula: `D${rn}/B${rn}` } : 0,
      { formula: `E${rn}/${occCount}` },
    ]);
    for (const c of [2, 3, 4, 5, 7]) r.getCell(c).numFmt = CURRENCY_FMT;
    r.getCell(6).numFmt = PCT_FMT;
  }
  const cEnd = Math.max(cStart, s.lastRow.number);
  const cTot = s.addRow([
    "TOTAL",
    sumFormula("B", cStart, cEnd, months.length),
    sumFormula("C", cStart, cEnd, months.length),
    sumFormula("D", cStart, cEnd, months.length),
    sumFormula("E", cStart, cEnd, months.length),
    months.length > 0 ? { formula: `IF(B${cEnd + 1}>0,D${cEnd + 1}/B${cEnd + 1},0)` } : 0,
    months.length > 0 ? { formula: `E${cEnd + 1}/${occCount}` } : 0,
  ]);
  styleTotalRow(cTot, 7);
  for (const c of [2, 3, 4, 5, 7]) cTot.getCell(c).numFmt = CURRENCY_FMT;
  cTot.getCell(6).numFmt = PCT_FMT;

  freezeAndFilter(s, header.number, end, 15);
  return s;
}
