import {
  AcBillPaymentClaim,
  AssetMaintenance,
  Building,
  BuildingUtilityBill,
  Expense,
  Lead,
  LeaveNotice,
  LedgerEntry,
  MealSkip,
  MeterReading,
  PaymentClaim,
  RoomBed,
  RoomChecklist,
  StaffSalaryPayment,
  Subscription,
  TenantStay,
  Ticket,
  User,
  VisitorLog,
  WardenSettlement,
} from "../../models/index.js";
import { getEnv } from "../env.js";
import { MAX_EXPORT_ROWS } from "./helpers.js";

function buildMonthFieldMatch(field, monthFilter) {
  if (!monthFilter) return {};
  if (monthFilter.start === monthFilter.end) return { [field]: monthFilter.start };
  return { [field]: { $gte: monthFilter.start, $lte: monthFilter.end } };
}

function buildDateFieldMatch(field, dateStart, dateEnd) {
  if (!dateStart || !dateEnd) return {};
  return { [field]: { $gte: dateStart, $lte: dateEnd } };
}

/**
 * Parallel, lean, secret-free data loader for Excel exports.
 * Uses LedgerEntry as the Single Source of Truth for cash collected & deposits held.
 * NEVER selects pinHash, kycIdEncrypted, recoveryCodeHash, or wifiPassword.
 */
export async function loadExportData(scope) {
  const { monthFilter, dateStart, dateEnd, bFilter, uFilter, buildingObjectId } = scope;
  const { appUrl } = getEnv();
  const baseUrl = String(appUrl || "").replace(/\/+$/, "");

  const utilityMatch = monthFilter
    ? {
        periodStart: { $lte: monthFilter.end },
        periodEnd: { $gte: monthFilter.start },
        ...bFilter,
      }
    : { ...bFilter };

  const [
    buildings,
    beds,
    tenants,
    subscriptions,
    rentClaims,
    ledgerEntries,
    allDepositLedger,
    allSubscriptionsForTenantTotals,
    allAcReadingsForTenantTotals,
    utilityBills,
    acReadings,
    acPayments,
    expenses,
    salaries,
    settlements,
    checkouts,
    tickets,
    leaveNotices,
    leads,
    assets,
    visitorLogs,
    checklists,
    mealSkips,
  ] = await Promise.all([
    Building.find({ status: { $ne: "ARCHIVED" } }).select("name code utilityBillingCycle").lean(),
    RoomBed.find(bFilter).select("buildingId roomNumber bedNumber roomType sharingType baseRent status").lean(),
    User.find({ role: "TENANT", ...uFilter })
      .select(
        "name phone email occupation guardianName guardianPhone permanentAddress kycIdMasked policeVerificationStatus agreementAcceptedAt buildingName roomNumber bedNumber currentBuildingId currentBedId status joiningDate checkoutDate monthlyRent securityDeposit depositStatus depositTerms depositCollectedAt depositPaymentMode depositPaymentRef depositReceivedBy billingCycleType isDeleted"
      )
      .sort({ status: 1, buildingName: 1, roomNumber: 1, name: 1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    Subscription.find({ ...buildMonthFieldMatch("billingMonth", monthFilter), ...bFilter })
      .populate("tenantId", "name phone status isDeleted")
      .sort({ billingMonth: -1, buildingName: 1, roomNumber: 1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    PaymentClaim.find({ ...buildMonthFieldMatch("billingMonth", monthFilter), ...bFilter })
      .select("+localFilePath")
      .populate("verifiedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    LedgerEntry.find({ ...buildMonthFieldMatch("billingMonth", monthFilter), ...bFilter })
      .populate("tenantId", "name roomNumber bedNumber buildingName")
      .sort({ occurredAt: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    LedgerEntry.find({ accountBucket: "SECURITY_DEPOSIT", ...bFilter })
      .select("tenantId type direction amount occurredAt")
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    Subscription.find(bFilter).select("tenantId totalAmount paidAmount status dueDate").limit(MAX_EXPORT_ROWS).lean(),
    MeterReading.find({ status: { $in: ["SENT", "PARTIALLY_PAID", "PAID"] }, ...bFilter })
      .select("roomNumber periodLabel billingMonth approvedAt createdAt allocations status")
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    BuildingUtilityBill.find(utilityMatch)
      .select("+localPhotoPath")
      .populate("recordedBy", "name")
      .sort({ periodStart: -1, buildingName: 1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    MeterReading.find({ ...buildMonthFieldMatch("billingMonth", monthFilter), ...bFilter })
      .select("+localPhotoPath")
      .sort({ billingMonth: -1, buildingName: 1, roomNumber: 1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    AcBillPaymentClaim.find({ ...buildMonthFieldMatch("billingMonth", monthFilter), ...bFilter })
      .select("+localFilePath")
      .populate("verifiedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    Expense.find({ ...buildMonthFieldMatch("billingMonth", monthFilter), ...bFilter })
      .select("+localFilePath")
      .populate("loggedBy", "name")
      .sort({ createdAt: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    StaffSalaryPayment.find({ ...buildMonthFieldMatch("billingMonth", monthFilter), ...bFilter })
      .sort({ paidAt: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    buildingObjectId
      ? Promise.resolve([])
      : WardenSettlement.find(buildDateFieldMatch("settledAt", dateStart, dateEnd))
          .sort({ settledAt: -1 })
          .limit(MAX_EXPORT_ROWS)
          .lean(),
    TenantStay.find({
      status: "CHECKED_OUT",
      ...buildDateFieldMatch("checkOutDate", dateStart, dateEnd),
      ...bFilter,
    })
      .populate("tenantId", "name phone")
      .sort({ checkOutDate: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    Ticket.find({ ...buildMonthFieldMatch("monthKey", monthFilter), ...bFilter })
      .sort({ createdAt: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    LeaveNotice.find({ ...buildDateFieldMatch("noticeSubmittedAt", dateStart, dateEnd), ...bFilter })
      .sort({ createdAt: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    Lead.find(bFilter).sort({ createdAt: -1 }).limit(MAX_EXPORT_ROWS).lean(),
    AssetMaintenance.find(bFilter).sort({ nextDueAt: 1 }).limit(MAX_EXPORT_ROWS).lean(),
    VisitorLog.find({ ...buildDateFieldMatch("createdAt", dateStart, dateEnd), ...bFilter })
      .sort({ createdAt: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    RoomChecklist.find({ ...buildDateFieldMatch("createdAt", dateStart, dateEnd), ...bFilter })
      .populate("recordedBy", "name")
      .sort({ createdAt: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean(),
    MealSkip.find(bFilter).sort({ dateKey: -1 }).limit(500).lean(),
  ]);

  const buildingMap = new Map(buildings.map((b) => [String(b._id), b]));
  const bedMap = new Map(beds.map((b) => [String(b._id), b]));
  const tenantMap = new Map(tenants.map((t) => [String(t._id), t]));

  // Reconcile per-tenant deposit held straight from immutable LedgerEntry (fixes stale user.depositStatus!)
  const tenantDepositHeld = new Map();
  const tenantDepositHasLedger = new Set();
  for (const e of allDepositLedger) {
    if (!e.tenantId) continue;
    const tid = String(e.tenantId);
    tenantDepositHasLedger.add(tid);
    const delta =
      e.type === "DEPOSIT_RECEIPT" && e.direction === "CREDIT"
        ? Number(e.amount || 0)
        : (e.type === "DEPOSIT_REFUND" || e.type === "ADJUSTMENT") && e.direction === "DEBIT"
          ? -Number(e.amount || 0)
          : 0;
    tenantDepositHeld.set(tid, Math.max(0, (tenantDepositHeld.get(tid) || 0) + delta));
  }

  // Lifetime per-tenant rollups + oldest due date
  const tenantRentDue = new Map();
  const tenantRentPaid = new Map();
  const tenantOldestDue = new Map();
  for (const s of allSubscriptionsForTenantTotals) {
    const tid = String(s.tenantId);
    const out = s.status === "CLOSED" ? 0 : Math.max(0, Number(s.totalAmount || 0) - Number(s.paidAmount || 0));
    tenantRentDue.set(tid, (tenantRentDue.get(tid) || 0) + out);
    tenantRentPaid.set(tid, (tenantRentPaid.get(tid) || 0) + Number(s.paidAmount || 0));
    if (out > 0 && s.dueDate) {
      const prev = tenantOldestDue.get(tid);
      if (!prev || new Date(s.dueDate) < new Date(prev)) tenantOldestDue.set(tid, s.dueDate);
    }
  }

  const tenantAcDue = new Map();
  const tenantAcPendingVerification = new Map();
  for (const r of allAcReadingsForTenantTotals) {
    for (const a of r.allocations || []) {
      const tid = String(a.tenantId);
      const st = a.status || "UNPAID";
      const amt = Number(a.amountPaise || 0);
      if (st === "UNPAID") {
        tenantAcDue.set(tid, (tenantAcDue.get(tid) || 0) + amt);
      } else if (st === "PENDING_VERIFICATION") {
        tenantAcPendingVerification.set(tid, (tenantAcPendingVerification.get(tid) || 0) + amt);
      }
    }
  }

  const tenantRentPendingClaims = new Map();
  for (const c of rentClaims) {
    if (c.status === "PENDING") {
      const tid = String(c.tenantId);
      tenantRentPendingClaims.set(tid, (tenantRentPendingClaims.get(tid) || 0) + Number(c.amountPaid || 0));
    }
  }

  const activeLeaveByTenant = new Map();
  for (const ln of leaveNotices) {
    if (["PENDING", "ACKNOWLEDGED"].includes(ln.status)) {
      activeLeaveByTenant.set(String(ln.tenantId), ln.intendedCheckoutDate);
    }
  }

  // Split subscriptions into active-tenant vs orphaned (deleted tenant) for accurate reporting!
  const activeSubscriptions = subscriptions.filter((s) => Boolean(s.tenantId && !s.tenantId.isDeleted));
  const orphanSubscriptions = subscriptions.filter((s) => !s.tenantId || s.tenantId.isDeleted);

  // Build lookup of original ledger entries referenced by REVERSAL entries (even across months)
  const reversalOriginalIds = ledgerEntries
    .filter((e) => e.type === "REVERSAL" && e.reversalOfEntryId)
    .map((e) => e.reversalOfEntryId);
  const ledgerTypeById = new Map(ledgerEntries.map((e) => [String(e._id), e.type]));
  const missingOriginalIds = reversalOriginalIds.filter((id) => !ledgerTypeById.has(String(id)));
  if (missingOriginalIds.length > 0) {
    const originals = await LedgerEntry.find({ _id: { $in: missingOriginalIds } })
      .select("type")
      .lean();
    for (const o of originals) ledgerTypeById.set(String(o._id), o.type);
  }

  // Separate direct/onboarding RENT_COLLECTION ledger entries (where claimId == null)
  const onboardingRentEntries = ledgerEntries.filter(
    (e) => e.type === "RENT_COLLECTION" && e.direction === "CREDIT" && !e.claimId
  );
  const netRentCollectedFromLedger = ledgerEntries.reduce((acc, e) => {
    if (e.type === "RENT_COLLECTION" && e.direction === "CREDIT") return acc + Number(e.amount || 0);
    if (e.type === "REVERSAL" && e.direction === "DEBIT") {
      const origType = e.reversalOfEntryId ? ledgerTypeById.get(String(e.reversalOfEntryId)) : null;
      const isRentReversal = origType === "RENT_COLLECTION" || (!origType && /rent/i.test(e.description || ""));
      if (isRentReversal) return acc - Number(e.amount || 0);
    }
    return acc;
  }, 0);

  // Net AC collected from ledger (captures approved portal claims + direct pay + checkout deductions - reversals)
  const netAcCollectedFromLedger = ledgerEntries.reduce((acc, e) => {
    if (e.type === "ELECTRICITY_COLLECTION" && e.direction === "CREDIT") return acc + Number(e.amount || 0);
    if (e.type === "REVERSAL" && e.direction === "DEBIT") {
      const origType = e.reversalOfEntryId ? ledgerTypeById.get(String(e.reversalOfEntryId)) : null;
      const isElecReversal =
        origType === "ELECTRICITY_COLLECTION" || (!origType && /electricity|ac /i.test(e.description || ""));
      if (isElecReversal) return acc - Number(e.amount || 0);
    }
    return acc;
  }, 0);

  const selectedBuildingName = buildingObjectId
    ? buildingMap.get(String(buildingObjectId))?.name || "Selected Building"
    : "All Buildings";

  return {
    baseUrl,
    selectedBuildingName,
    buildings,
    buildingMap,
    beds,
    bedMap,
    tenants,
    tenantMap,
    tenantDepositHeld,
    tenantDepositHasLedger,
    tenantRentDue,
    tenantRentPaid,
    tenantOldestDue,
    tenantAcDue,
    tenantAcPendingVerification,
    tenantRentPendingClaims,
    activeLeaveByTenant,
    subscriptions,
    activeSubscriptions,
    orphanSubscriptions,
    rentClaims,
    ledgerEntries,
    ledgerTypeById,
    onboardingRentEntries,
    netRentCollectedFromLedger: Math.max(0, netRentCollectedFromLedger),
    netAcCollectedFromLedger: Math.max(0, netAcCollectedFromLedger),
    utilityBills,
    acReadings,
    acPayments,
    expenses,
    salaries,
    settlements,
    checkouts,
    tickets,
    leaveNotices,
    leads,
    assets,
    visitorLogs,
    checklists,
    mealSkips,
  };
}

export function buildFileUrl(baseUrl, kind, id, cloudinaryUrl, localPath = "") {
  if (cloudinaryUrl) return cloudinaryUrl;
  if (!id || !localPath) return "—";
  return baseUrl ? `${baseUrl}/api/files/${kind}/${id}` : `/api/files/${kind}/${id}`;
}
