import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { getDisplayRentStatus } from "@/lib/billing.js";
import { diffIstDaysInclusive } from "@/lib/ist.js";
import { paiseToRupees } from "@/lib/money.js";
import { requireRole } from "@/lib/rbac.js";
import { buildWhatsappUrl } from "@/lib/whatsapp.js";
import { expandMonthRange, resolveExportScope } from "@/lib/excel/helpers.js";
import { loadExportData } from "@/lib/excel/dataLoader.js";

export const dynamic = "force-dynamic";

/**
 * Owner-only JSON twin of the Excel Export Center.
 * Reuses resolveExportScope() and loadExportData() so in-app reports and Excel downloads
 * ALWAYS show 100% identical numbers.
 */
export async function GET(request) {
  try {
    await requireRole(request, ["OWNER"]);
    const { searchParams } = new URL(request.url);
    const range = searchParams.get("range") || "all";
    const billingMonth = searchParams.get("billingMonth") || undefined;
    const startMonth = searchParams.get("startMonth") || undefined;
    const endMonth = searchParams.get("endMonth") || undefined;
    const buildingId = searchParams.get("buildingId") || null;

    const scope = resolveExportScope({ range, billingMonth, startMonth, endMonth, buildingId });
    const data = await loadExportData(scope);

    // ── Summary KPIs (exact parity with buildSummarySheet) ──
    const rentBilledPaise = data.activeSubscriptions.reduce((a, x) => a + Number(x.totalAmount || 0), 0);
    const rentCollectedPaise = data.netRentCollectedFromLedger;
    const onboardingRentPaise = data.onboardingRentEntries.reduce((a, x) => a + Number(x.amount || 0), 0);
    const portalRentPaise = data.rentClaims
      .filter((c) => c.status === "APPROVED")
      .reduce((a, x) => a + Number(x.amountPaid || 0), 0);
    const rentOutstandingPaise = data.activeSubscriptions
      .filter((x) => x.status !== "CLOSED")
      .reduce((a, x) => a + Math.max(0, Number(x.totalAmount || 0) - Number(x.paidAmount || 0)), 0);

    const acBilledPaise = data.acReadings
      .filter((r) => ["SENT", "PARTIALLY_PAID", "PAID"].includes(r.status))
      .reduce((a, x) => a + Number(x.totalBillPaise || 0), 0);
    const acClaimsApprovedPaise = data.acPayments
      .filter((p) => p.status === "APPROVED")
      .reduce((a, x) => a + Number(x.amountPaidPaise || 0), 0);
    const acCollectedPaise = Math.max(acClaimsApprovedPaise, data.netAcCollectedFromLedger ?? acClaimsApprovedPaise);
    const acPendingPaise = Math.max(0, acBilledPaise - acCollectedPaise);

    const utilityTotalPaise = data.utilityBills.reduce((a, x) => a + Number(x.billAmountPaise || 0), 0);
    const utilityPaidPaise = data.utilityBills
      .filter((b) => b.status === "PAID")
      .reduce((a, x) => a + Number(x.billAmountPaise || 0), 0);
    const utilityUnpaidPaise = utilityTotalPaise - utilityPaidPaise;
    const pgAbsorbedPaise = utilityTotalPaise - acCollectedPaise;

    const expensesApprovedPaise = data.expenses
      .filter((e) => e.approvalStatus === "APPROVED")
      .reduce((a, x) => a + Number(x.amount || 0), 0);
    const salariesTotalPaise = data.salaries.reduce((a, x) => a + Number(x.amountPaise || 0), 0);

    let depositsHeldPaise = 0;
    for (const t of data.tenants) {
      if (t.status !== "ACTIVE" || t.isDeleted) continue;
      const tid = String(t._id);
      if (data.tenantDepositHasLedger.has(tid)) {
        depositsHeldPaise += data.tenantDepositHeld.get(tid) || 0;
      } else if (t.depositStatus === "HELD") {
        depositsHeldPaise += Number(t.securityDeposit || 0);
      }
    }

    const activeTenantsList = data.tenants.filter((t) => t.status === "ACTIVE" && !t.isDeleted);
    const totalBeds = data.beds.length;
    const occupiedBeds = data.beds.filter((b) => b.status === "OCCUPIED").length;
    const vacantBeds = data.beds.filter((b) => b.status === "VACANT").length;
    const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;
    const potentialMonthlyRentPaise = data.beds.reduce((a, b) => a + Number(b.baseRent || 0), 0);
    const bookedMonthlyRentPaise = activeTenantsList.reduce((a, t) => a + Number(t.monthlyRent || 0), 0);
    const vacancyLossMonthlyPaise = Math.max(0, potentialMonthlyRentPaise - bookedMonthlyRentPaise);
    const avgRentPerBedPaise = occupiedBeds > 0 ? Math.round(bookedMonthlyRentPaise / occupiedBeds) : 0;
    const totalOutflowPaise = utilityTotalPaise + expensesApprovedPaise + salariesTotalPaise;
    const cashProfitPaise = rentCollectedPaise + acCollectedPaise - totalOutflowPaise;
    const projectedProfitPaise = cashProfitPaise + rentOutstandingPaise + acPendingPaise;
    const healthLabel =
      occupancyPct >= 80 && cashProfitPaise >= 0
        ? "HEALTHY"
        : occupancyPct < 50
          ? "CRITICAL"
          : "NEEDS_ATTENTION";

    // Prorated month-wise profit rollup (net of REVERSAL entries!)
    const proratedUtilByMonth = new Map();
    const monthsSet = new Set();
    data.activeSubscriptions.forEach((x) => monthsSet.add(x.billingMonth));
    data.ledgerEntries.forEach((x) => x.billingMonth && monthsSet.add(x.billingMonth));
    data.acPayments.forEach((x) => monthsSet.add(x.billingMonth));
    data.expenses.forEach((x) => monthsSet.add(x.billingMonth));
    data.salaries.forEach((x) => monthsSet.add(x.billingMonth));
    for (const ub of data.utilityBills) {
      const covered = expandMonthRange(ub.periodStart, ub.periodEnd);
      const perM = covered.length > 0 ? Math.round(Number(ub.billAmountPaise || 0) / covered.length) : Number(ub.billAmountPaise || 0);
      for (const mk of covered) {
        monthsSet.add(mk);
        proratedUtilByMonth.set(mk, (proratedUtilByMonth.get(mk) || 0) + perM);
      }
    }
    const ledgerTypeById = data.ledgerTypeById || new Map(data.ledgerEntries.map((e) => [String(e._id), e.type]));
    const monthlyRollup = Array.from(monthsSet)
      .filter(Boolean)
      .sort()
      .map((mk) => {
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
        return {
          month: mk,
          rentBilledPaise: rb,
          rentCollectedPaise: rc,
          acCollectedPaise: ac,
          utilityProratedPaise: ue,
          expensesPaise: ex,
          salariesPaise: sa,
          netProfitPaise: rc + ac - (ue + ex + sa),
        };
      });
    // Normalize outflow to a monthly average so break-even beds is accurate across multi-month ranges
    const monthsInScope = Math.max(1, monthlyRollup.length);
    const avgMonthlyOutflowPaise = Math.round(totalOutflowPaise / monthsInScope);
    const breakEvenBeds = avgRentPerBedPaise > 0 ? Math.ceil(avgMonthlyOutflowPaise / avgRentPerBedPaise) : 0;

    // ── Who Owes Money ──
    const pendingClaimBySub = new Set(
      data.rentClaims.filter((c) => c.status === "PENDING" && c.subscriptionId).map((c) => String(c.subscriptionId))
    );
    const whoOwes = [];
    for (const t of activeTenantsList) {
      const tid = String(t._id);
      const rentDuePaise = data.tenantRentDue.get(tid) || 0;
      const acDuePaise = data.tenantAcDue.get(tid) || 0;
      const acPendingVerificationPaise = data.tenantAcPendingVerification?.get(tid) || 0;
      const rentPendingProofPaise = data.tenantRentPendingClaims?.get(tid) || 0;
      const pendingProofPaise = acPendingVerificationPaise + rentPendingProofPaise;
      const totalDuePaise = rentDuePaise + acDuePaise + acPendingVerificationPaise;
      if (totalDuePaise <= 0) continue;
      const oldestDue = data.tenantOldestDue.get(tid) || null;
      const daysOverdue =
        oldestDue && new Date(oldestDue) < new Date()
          ? Math.max(0, diffIstDaysInclusive(oldestDue, new Date()) - 1)
          : 0;
      const priority =
        pendingProofPaise > 0
          ? "REVIEW"
          : daysOverdue > 7 || totalDuePaise >= 1000000
            ? "HIGH"
            : daysOverdue > 0
              ? "MEDIUM"
              : "NORMAL";
      whoOwes.push({
        tenantId: tid,
        name: t.name,
        phone: t.phone || "",
        buildingName: t.buildingName || "",
        roomNumber: t.roomNumber || "-",
        bedNumber: t.bedNumber || "-",
        rentDuePaise,
        acDuePaise: acDuePaise + acPendingVerificationPaise,
        acUnpaidPaise: acDuePaise,
        acPendingVerificationPaise,
        rentPendingProofPaise,
        pendingProofPaise,
        totalDuePaise,
        daysOverdue,
        priority,
        whatsappUrl:
          pendingProofPaise > 0
            ? ""
            : buildWhatsappUrl(
                t.phone,
                `Hi ${t.name}, friendly reminder from ${t.buildingName || "Warden PG"}: your pending balance is ₹${paiseToRupees(totalDuePaise).toLocaleString("en-IN")} (Rent: ₹${paiseToRupees(rentDuePaise)}, AC Bill: ₹${paiseToRupees(acDuePaise)}). Please pay via the Warden PG portal.`
              ),
      });
    }
    whoOwes.sort((a, b) => b.totalDuePaise - a.totalDuePaise);

    // ── Tenants Master (reconciled, safe projection) ──
    const tenants = data.tenants.map((t) => {
      const tid = String(t._id);
      const bed = t.currentBedId ? data.bedMap.get(String(t.currentBedId)) : null;
      const depositHeldPaise = data.tenantDepositHasLedger.has(tid)
        ? data.tenantDepositHeld.get(tid) || 0
        : t.depositStatus === "HELD"
          ? Number(t.securityDeposit || 0)
          : 0;
      const depositStatus =
        depositHeldPaise > 0
          ? "HELD"
          : t.depositStatus && t.depositStatus !== "NOT_APPLICABLE"
            ? t.depositStatus
            : Number(t.securityDeposit || 0) > 0
              ? "PENDING_COLLECTION"
              : "NOT_APPLICABLE";
      return {
        _id: tid,
        name: t.name,
        phone: t.phone || "",
        email: t.email || "",
        status: t.status,
        buildingName: t.buildingName || data.buildingMap.get(String(t.currentBuildingId))?.name || "",
        roomNumber: t.roomNumber || "-",
        bedNumber: t.bedNumber || "-",
        roomType: bed?.roomType || "",
        sharingType: bed?.sharingType || "",
        kycIdMasked: t.kycIdMasked || "",
        missingKyc: !t.kycIdMasked,
        policeVerificationStatus: t.policeVerificationStatus || "PENDING",
        agreementAcceptedAt: t.agreementAcceptedAt || null,
        joiningDate: t.joiningDate || null,
        monthlyRentPaise: Number(t.monthlyRent || 0),
        securityDepositPaise: Number(t.securityDeposit || 0),
        depositHeldPaise,
        depositStatus,
        rentDuePaise: data.tenantRentDue.get(tid) || 0,
        acDuePaise: data.tenantAcDue.get(tid) || 0,
        totalPaidPaise: data.tenantRentPaid.get(tid) || 0,
      };
    });

    // ── Rent Payments (merged portal + onboarding/direct) ──
    const rentPayments = [
      ...data.onboardingRentEntries.map((e) => ({
        _id: String(e._id),
        date: e.occurredAt || e.createdAt,
        month: e.billingMonth,
        tenantName: e.tenantId?.name || "Tenant",
        roomLabel: e.tenantId?.roomNumber ? `${e.tenantId.roomNumber}/${e.tenantId.bedNumber || "-"}` : "-",
        amountPaise: Number(e.amount || 0),
        source: "ONBOARDING / DIRECT",
        status: "APPROVED",
        ref: e.txRef || "",
        note: e.description || "",
      })),
      ...data.rentClaims.map((c) => ({
        _id: String(c._id),
        date: c.createdAt,
        month: c.billingMonth,
        tenantName: c.tenantName,
        roomLabel: `${c.roomNumber}/${c.bedNumber}`,
        amountPaise: Number(c.amountPaid || 0),
        source: `PORTAL (${c.paidTo})`,
        status: c.status,
        ref: c.receiptNumber || c.utrNumber || "",
        note: c.rejectionReason || "",
      })),
    ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    // ── AC Shares (1 row per roommate) ──
    const acShares = [];
    for (const r of data.acReadings) {
      const billableAllocs = (r.allocations || []).filter((x) => Number(x.amountPaise || 0) > 0);
      const paidAllocsCount = billableAllocs.filter((x) => x.status === "PAID").length;
      for (const a of r.allocations || []) {
        acShares.push({
          readingId: String(r._id),
          month: r.billingMonth,
          periodLabel: r.periodLabel || r.billingMonth,
          roomNumber: r.roomNumber,
          unitsConsumed: r.unitsConsumed,
          ratePerUnitPaise: r.ratePerUnitPaise,
          totalBillPaise: r.totalBillPaise,
          roomStatus: r.status,
          roomPaidCount: paidAllocsCount,
          roomTotalCount: billableAllocs.length,
          tenantName: a.tenantName,
          bedNumber: a.bedNumber,
          amountPaise: Number(a.amountPaise || 0),
          status: a.status || "UNPAID",
          paidByTenantName: a.paidByTenantName || "",
          receiptNumber: a.receiptNumber || "",
        });
      }
    }

    // ── Combined flat log preview ──
    const combinedRows = [
      ...data.activeSubscriptions.map((sub) => ({
        type: "RENT_CYCLE",
        date: sub.cycleStart,
        month: sub.billingMonth,
        party: sub.tenantId?.name || "Tenant",
        room: `${sub.roomNumber}/${sub.bedNumber}`,
        status: sub.status,
        inflowPaise: 0,
        outflowPaise: 0,
        pendingPaise: sub.status === "CLOSED" ? 0 : Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0)),
        note: `Billed ₹${paiseToRupees(sub.totalAmount)}`,
      })),
      ...rentPayments.map((p) => ({
        type: "RENT_PAYMENT",
        date: p.date,
        month: p.month,
        party: p.tenantName,
        room: p.roomLabel,
        status: p.status,
        inflowPaise: p.status === "APPROVED" ? p.amountPaise : 0,
        outflowPaise: 0,
        pendingPaise: p.status === "PENDING" ? p.amountPaise : 0,
        note: p.source,
      })),
      ...data.acPayments.map((p) => ({
        type: "AC_PAYMENT",
        date: p.createdAt,
        month: p.billingMonth,
        party: p.payerTenantName,
        room: p.roomNumber,
        status: p.status,
        inflowPaise: p.status === "APPROVED" ? Number(p.amountPaidPaise || 0) : 0,
        outflowPaise: 0,
        pendingPaise: p.status === "PENDING" ? Number(p.amountPaidPaise || 0) : 0,
        note: p.periodLabel || p.billingMonth,
      })),
      ...data.utilityBills.map((ub) => ({
        type: "MAIN_ELECTRICITY",
        date: ub.paidAt || ub.createdAt,
        month: ub.periodStart,
        party: ub.buildingName || "DISCOM",
        room: "Main Meter",
        status: ub.status,
        inflowPaise: 0,
        outflowPaise: ub.status === "PAID" ? Number(ub.billAmountPaise || 0) : 0,
        pendingPaise: ub.status === "UNPAID" ? Number(ub.billAmountPaise || 0) : 0,
        note: ub.periodLabel || `${ub.periodStart}–${ub.periodEnd}`,
      })),
      ...data.expenses.map((e) => ({
        type: "EXPENSE",
        date: e.createdAt,
        month: e.billingMonth,
        party: e.category,
        room: "-",
        status: e.approvalStatus,
        inflowPaise: 0,
        outflowPaise: e.approvalStatus === "APPROVED" ? Number(e.amount || 0) : 0,
        pendingPaise: e.approvalStatus === "PENDING" ? Number(e.amount || 0) : 0,
        note: e.note,
      })),
      ...data.salaries.map((s) => ({
        type: "SALARY",
        date: s.paidAt,
        month: s.billingMonth,
        party: s.staffName,
        room: s.staffRole,
        status: "PAID",
        inflowPaise: 0,
        outflowPaise: Number(s.amountPaise || 0),
        pendingPaise: 0,
        note: s.type,
      })),
    ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    return okResponse({
      scopeLabel: scope.scopeLabel,
      selectedBuildingName: data.selectedBuildingName,
      buildings: data.buildings.map((b) => ({ _id: String(b._id), name: b.name, code: b.code })),
      summary: {
        healthLabel,
        occupancyPct,
        totalBeds,
        occupiedBeds,
        vacantBeds,
        potentialMonthlyRentPaise,
        bookedMonthlyRentPaise,
        vacancyLossMonthlyPaise,
        avgRentPerBedPaise,
        breakEvenBeds,
        rentBilledPaise,
        rentCollectedPaise,
        onboardingRentPaise,
        portalRentPaise,
        rentOutstandingPaise,
        acBilledPaise,
        acCollectedPaise,
        acPendingPaise,
        utilityTotalPaise,
        utilityPaidPaise,
        utilityUnpaidPaise,
        pgAbsorbedPaise,
        expensesApprovedPaise,
        salariesTotalPaise,
        totalOutflowPaise,
        cashProfitPaise,
        projectedProfitPaise,
        depositsHeldPaise,
        missingKycCount: activeTenantsList.filter((t) => !t.kycIdMasked).length,
        pendingRentClaims: data.rentClaims.filter((c) => c.status === "PENDING").length,
        pendingAcPayments: data.acPayments.filter((p) => p.status === "PENDING").length,
        unpaidUtilityBills: data.utilityBills.filter((b) => b.status === "UNPAID").length,
        openTickets: data.tickets.filter((t) => ["OPEN", "IN_PROGRESS", "REOPENED"].includes(t.status)).length,
        activeLeaveNotices: data.leaveNotices.filter((l) => ["PENDING", "ACKNOWLEDGED"].includes(l.status)).length,
        openLeads: data.leads.filter((l) => ["NEW", "FOLLOW_UP", "VISITED"].includes(l.status)).length,
      },
      monthlyRollup,
      whoOwes,
      tenants,
      utilityBills: data.utilityBills.map((b) => ({
        _id: String(b._id),
        buildingName: b.buildingName,
        periodLabel: b.periodLabel || `${b.periodStart}–${b.periodEnd}`,
        coveredMonths: expandMonthRange(b.periodStart, b.periodEnd).length,
        totalUnits: b.totalUnits,
        billAmountPaise: Number(b.billAmountPaise || 0),
        status: b.status,
        paidAt: b.paidAt,
        paymentRef: b.paymentRef || "",
      })),
      rentCycles: data.activeSubscriptions.map((s) => ({
        _id: String(s._id),
        month: s.billingMonth,
        tenantName: s.tenantId?.name || "Tenant",
        roomLabel: `${s.roomNumber}/${s.bedNumber}`,
        totalAmountPaise: Number(s.totalAmount || 0),
        paidAmountPaise: Number(s.paidAmount || 0),
        outstandingPaise: s.status === "CLOSED" ? 0 : Math.max(0, Number(s.totalAmount || 0) - Number(s.paidAmount || 0)),
        status: getDisplayRentStatus(s, { hasPendingClaim: pendingClaimBySub.has(String(s._id)) }),
        rawStatus: s.status,
        dueDate: s.dueDate,
      })),
      rentPayments,
      acShares,
      expenses: data.expenses.map((e) => ({
        _id: String(e._id),
        month: e.billingMonth,
        category: e.category,
        paidFrom: e.paidFrom,
        amountPaise: Number(e.amount || 0),
        approvalStatus: e.approvalStatus,
        note: e.note,
      })),
      salaries: data.salaries.map((s) => ({
        _id: String(s._id),
        month: s.billingMonth,
        staffName: s.staffName,
        staffRole: s.staffRole,
        type: s.type,
        amountPaise: Number(s.amountPaise || 0),
        paymentMode: s.paymentMode,
      })),
      checkouts: data.checkouts,
      tickets: data.tickets,
      leaveNotices: data.leaveNotices,
      leads: data.leads,
      assets: data.assets,
      visitorLogs: data.visitorLogs,
      checklists: data.checklists,
      mealSkips: data.mealSkips,
      combinedRows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
