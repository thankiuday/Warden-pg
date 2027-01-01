import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { getDisplayRentStatus } from "@/lib/billing.js";
import { getMonthKey } from "@/lib/ist.js";
import { paiseToRupees } from "@/lib/money.js";
import { buildBuildingScopeFilter, requireRole } from "@/lib/rbac.js";
import { buildWhatsappUrl } from "@/lib/whatsapp.js";
import {
  AcBillPaymentClaim,
  Building,
  LedgerEntry,
  MeterReading,
  PaymentClaim,
  Subscription,
  User,
} from "@/models/index.js";

export const dynamic = "force-dynamic";

/**
 * Unified Tenant-Wise Payment Matrix ("Who Paid What").
 * Powers Owner Billing's default tab, Owner Home quick card, and Room Bed Inspector.
 *
 * Returns one row per active tenant combining:
 *  - Rent cycle(s) for the selected month (or all time) with human status (PAID / PARTIAL / PENDING_PROOF / DUE / OVERDUE)
 *  - AC room electricity share(s) with exact room split progress (e.g. "1/3 paid")
 *  - Security deposit held (reconciled from immutable LedgerEntry)
 *  - Pending proof flags so staff never send reminders to tenants awaiting review
 */
export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const range = searchParams.get("range") === "all" ? "all" : "month";
    const billingMonth = searchParams.get("billingMonth") || getMonthKey();
    const buildingId = searchParams.get("buildingId") || null;
    const statusFilter = searchParams.get("filter") || "ALL";
    const q = String(searchParams.get("q") || "").trim().toLowerCase();

    const userQuery = {
      role: "TENANT",
      status: "ACTIVE",
      isDeleted: { $ne: true },
      ...buildBuildingScopeFilter(actor, "currentBuildingId", buildingId),
    };
    const bScope = buildBuildingScopeFilter(actor, "buildingId", buildingId);

    const [buildings, tenants, subscriptions, rentClaims, acReadings, acClaims, depositLedger] =
      await Promise.all([
        Building.find({ status: { $ne: "ARCHIVED" } }).select("name code").lean(),
        User.find(userQuery)
          .select(
            "name phone buildingName roomNumber bedNumber currentBuildingId currentBedId monthlyRent securityDeposit depositStatus joiningDate"
          )
          .sort({ buildingName: 1, roomNumber: 1, bedNumber: 1, name: 1 })
          .lean(),
        Subscription.find({
          ...(range === "month" ? { billingMonth } : {}),
          ...bScope,
        })
          .sort({ billingMonth: -1, createdAt: -1 })
          .lean(),
        PaymentClaim.find({
          status: "PENDING",
          ...(range === "month" ? { billingMonth } : {}),
          ...bScope,
        })
          .select("tenantId subscriptionId billingMonth amountPaid")
          .lean(),
        MeterReading.find({
          status: { $in: ["SENT", "PARTIALLY_PAID", "PAID"] },
          ...(range === "month" ? { billingMonth } : {}),
          ...bScope,
        })
          .sort({ createdAt: -1 })
          .lean(),
        AcBillPaymentClaim.find({
          status: "PENDING",
          ...(range === "month" ? { billingMonth } : {}),
          ...bScope,
        })
          .select("meterReadingId payerTenantId coveredTenantIds amountPaidPaise")
          .lean(),
        LedgerEntry.find({
          accountBucket: "SECURITY_DEPOSIT",
          ...bScope,
        })
          .select("tenantId type direction amount")
          .lean(),
      ]);

    const tenantIdSet = new Set(tenants.map((t) => String(t._id)));

    // Index pending rent claims by tenantId & subscriptionId
    const pendingRentByTenant = new Map();
    const pendingRentSubIds = new Set();
    for (const c of rentClaims) {
      const tid = String(c.tenantId);
      if (c.subscriptionId) pendingRentSubIds.add(String(c.subscriptionId));
      pendingRentByTenant.set(tid, (pendingRentByTenant.get(tid) || 0) + Number(c.amountPaid || 0));
    }

    // Index subscriptions by tenantId
    const subsByTenant = new Map();
    for (const sub of subscriptions) {
      const tid = String(sub.tenantId);
      if (!tenantIdSet.has(tid)) continue;
      if (!subsByTenant.has(tid)) subsByTenant.set(tid, []);
      subsByTenant.get(tid).push(sub);
    }

    // Reconcile deposit held per tenant from immutable LedgerEntry
    const depositHeldMap = new Map();
    const depositHasLedger = new Set();
    for (const e of depositLedger) {
      if (!e.tenantId) continue;
      const tid = String(e.tenantId);
      depositHasLedger.add(tid);
      const delta =
        e.type === "DEPOSIT_RECEIPT" && e.direction === "CREDIT"
          ? Number(e.amount || 0)
          : (e.type === "DEPOSIT_REFUND" || e.type === "ADJUSTMENT") && e.direction === "DEBIT"
            ? -Number(e.amount || 0)
            : 0;
      depositHeldMap.set(tid, Math.max(0, (depositHeldMap.get(tid) || 0) + delta));
    }

    // Index AC shares per tenant with room progress
    const acByTenant = new Map();
    for (const r of acReadings) {
      const billableAllocs = (r.allocations || []).filter((x) => Number(x.amountPaise || 0) > 0);
      const roomPaidCount = billableAllocs.filter((x) => x.status === "PAID").length;
      const roomTotalCount = billableAllocs.length;
      const unpaidNames = billableAllocs
        .filter((x) => (x.status || "UNPAID") === "UNPAID")
        .map((x) => x.tenantName);

      for (const a of billableAllocs) {
        const tid = String(a.tenantId);
        if (!tenantIdSet.has(tid)) continue;
        if (!acByTenant.has(tid)) acByTenant.set(tid, []);
        acByTenant.get(tid).push({
          readingId: String(r._id),
          roomNumber: r.roomNumber,
          periodLabel: r.periodLabel || r.billingMonth,
          billingMonth: r.billingMonth,
          roomTotalPaise: Number(r.totalBillPaise || 0),
          roomStatus: r.status,
          roomPaidCount,
          roomTotalCount,
          unpaidRoommates: unpaidNames,
          amountPaise: Number(a.amountPaise || 0),
          status: a.status || "UNPAID",
          paidByTenantName: a.paidByTenantName || "",
          receiptNumber: a.receiptNumber || "",
          pendingClaimId: a.activeClaimId ? String(a.activeClaimId) : null,
        });
      }
    }

    // Count pending AC claim coverage for sanity
    const pendingAcCountByTenant = new Map();
    for (const c of acClaims) {
      for (const cid of c.coveredTenantIds || []) {
        const tid = String(cid);
        pendingAcCountByTenant.set(tid, (pendingAcCountByTenant.get(tid) || 0) + 1);
      }
    }

    const allRows = tenants.map((t) => {
      const tid = String(t._id);
      const tSubs = subsByTenant.get(tid) || [];
      const rentBilledPaise = tSubs.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
      const rentPaidPaise = tSubs.reduce((s, x) => s + Number(x.paidAmount || 0), 0);
      const rentDuePaise = tSubs.reduce(
        (s, x) => (x.status === "CLOSED" ? s : s + Math.max(0, Number(x.totalAmount || 0) - Number(x.paidAmount || 0))),
        0
      );
      const rentPendingProofPaise = pendingRentByTenant.get(tid) || 0;
      const hasPendingRentClaim = tSubs.some((x) => pendingRentSubIds.has(String(x._id))) || rentPendingProofPaise > 0;
      const openSub = tSubs.find((x) => x.status !== "CLOSED") || tSubs[0] || null;
      const rentStatus = tSubs.length === 0
        ? "NO_CYCLE"
        : rentDuePaise <= 0
          ? "PAID"
          : getDisplayRentStatus(openSub, { hasPendingClaim: hasPendingRentClaim });

      const tAc = acByTenant.get(tid) || [];
      const acBilledPaise = tAc.reduce((s, x) => s + x.amountPaise, 0);
      const acPaidPaise = tAc.filter((x) => x.status === "PAID").reduce((s, x) => s + x.amountPaise, 0);
      const acUnpaidPaise = tAc.filter((x) => x.status === "UNPAID").reduce((s, x) => s + x.amountPaise, 0);
      const acPendingVerificationPaise = tAc
        .filter((x) => x.status === "PENDING_VERIFICATION")
        .reduce((s, x) => s + x.amountPaise, 0);
      const acStatus =
        tAc.length === 0
          ? "NO_BILL"
          : acUnpaidPaise === 0 && acPendingVerificationPaise === 0
            ? "PAID"
            : acPendingVerificationPaise > 0 && acUnpaidPaise === 0
              ? "PENDING_VERIFICATION"
              : acPaidPaise > 0
                ? "PARTIALLY_PAID"
                : "UNPAID";

      const depositHeldPaise = depositHasLedger.has(tid)
        ? depositHeldMap.get(tid) || 0
        : t.depositStatus === "HELD"
          ? Number(t.securityDeposit || 0)
          : 0;
      const depositStatus =
        depositHeldPaise > 0
          ? "HELD"
          : Number(t.securityDeposit || 0) > 0
            ? t.depositStatus && t.depositStatus !== "NOT_APPLICABLE"
              ? t.depositStatus
              : "PENDING_COLLECTION"
            : "NOT_APPLICABLE";

      const pendingProofTotalPaise = rentPendingProofPaise + acPendingVerificationPaise;
      const actionableDuePaise = rentDuePaise + acUnpaidPaise;
      const totalOutstandingPaise = rentDuePaise + acUnpaidPaise + acPendingVerificationPaise;

      let overallStatus = "PAID";
      if (rentStatus === "OVERDUE") overallStatus = "OVERDUE";
      else if (pendingProofTotalPaise > 0 && actionableDuePaise === 0) overallStatus = "PENDING_PROOF";
      else if (pendingProofTotalPaise > 0) overallStatus = "PENDING_PROOF";
      else if (actionableDuePaise > 0) overallStatus = "DUE";
      else if (rentStatus === "NO_CYCLE" && acStatus === "NO_BILL") overallStatus = "NO_BILL";

      const whatsappUrl =
        actor.role === "OWNER" && actionableDuePaise > 0 && pendingProofTotalPaise === 0
          ? buildWhatsappUrl(
              t.phone,
              `Hi ${t.name}, friendly reminder from ${t.buildingName || "Warden PG"}: your pending balance is ₹${paiseToRupees(actionableDuePaise).toLocaleString("en-IN")}${rentDuePaise > 0 ? ` (Rent: ₹${paiseToRupees(rentDuePaise)})` : ""}${acUnpaidPaise > 0 ? ` (AC Bill: ₹${paiseToRupees(acUnpaidPaise)})` : ""}. Please pay via the Warden PG portal.`
            )
          : "";

      return {
        tenantId: tid,
        name: t.name,
        phone: actor.role === "OWNER" ? t.phone || "" : "",
        buildingId: t.currentBuildingId ? String(t.currentBuildingId) : null,
        buildingName: t.buildingName || "",
        roomNumber: t.roomNumber || "-",
        bedNumber: t.bedNumber || "-",
        monthlyRentPaise: Number(t.monthlyRent || 0),
        overallStatus,
        rent: {
          status: rentStatus,
          billedPaise: rentBilledPaise,
          paidPaise: rentPaidPaise,
          duePaise: rentDuePaise,
          pendingProofPaise: rentPendingProofPaise,
          openSubscriptionId: openSub && openSub.status !== "CLOSED" ? String(openSub._id) : null,
          cycleCount: tSubs.length,
        },
        ac: {
          status: acStatus,
          billedPaise: acBilledPaise,
          paidPaise: acPaidPaise,
          unpaidPaise: acUnpaidPaise,
          pendingVerificationPaise: acPendingVerificationPaise,
          pendingProofCount: pendingAcCountByTenant.get(tid) || 0,
          bills: tAc,
        },
        deposit: {
          status: depositStatus,
          agreedPaise: Number(t.securityDeposit || 0),
          heldPaise: depositHeldPaise,
        },
        actionableDuePaise,
        totalOutstandingPaise,
        pendingProofTotalPaise,
        whatsappUrl,
      };
    });

    const summary = {
      totalTenants: allRows.length,
      fullyPaidCount: allRows.filter((r) => r.totalOutstandingPaise === 0 && r.overallStatus !== "NO_BILL").length,
      rentUnpaidCount: allRows.filter((r) => r.rent.duePaise > 0).length,
      acUnpaidCount: allRows.filter((r) => r.ac.unpaidPaise > 0).length,
      pendingProofCount: allRows.filter((r) => r.pendingProofTotalPaise > 0).length,
      overdueCount: allRows.filter((r) => r.rent.status === "OVERDUE").length,
      totalRentCollectedPaise: allRows.reduce((s, r) => s + r.rent.paidPaise, 0),
      totalRentDuePaise: allRows.reduce((s, r) => s + r.rent.duePaise, 0),
      totalAcCollectedPaise: allRows.reduce((s, r) => s + r.ac.paidPaise, 0),
      totalAcUnpaidPaise: allRows.reduce((s, r) => s + r.ac.unpaidPaise, 0),
      totalAcPendingVerificationPaise: allRows.reduce((s, r) => s + r.ac.pendingVerificationPaise, 0),
      totalDepositsHeldPaise: allRows.reduce((s, r) => s + r.deposit.heldPaise, 0),
    };

    const filtered = allRows.filter((r) => {
      if (q) {
        const hay = `${r.name} ${r.phone} ${r.buildingName} ${r.roomNumber}/${r.bedNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === "PAID") return r.totalOutstandingPaise === 0 && r.overallStatus !== "NO_BILL";
      if (statusFilter === "PENDING_PROOF") return r.pendingProofTotalPaise > 0;
      if (statusFilter === "RENT_DUE") return r.rent.duePaise > 0;
      if (statusFilter === "AC_DUE") return r.ac.unpaidPaise > 0;
      if (statusFilter === "OVERDUE") return r.rent.status === "OVERDUE";
      return true;
    });

    return okResponse({
      range,
      billingMonth,
      buildings: buildings.map((b) => ({ _id: String(b._id), name: b.name, code: b.code })),
      summary,
      tenants: filtered,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
