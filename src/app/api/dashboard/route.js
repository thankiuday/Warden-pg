import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, buildTicketScopeFilter, requireAuth } from "@/lib/rbac.js";
import { expandMonthRange } from "@/lib/excel/helpers.js";
import { getMonthKey } from "@/lib/ist.js";
import { calculateWardenCashPosition } from "@/lib/services/wardenCashService.js";
import {
  AcBillPaymentClaim,
  Announcement,
  BuildingUtilityBill,
  Expense,
  LedgerEntry,
  MeterReading,
  Notification,
  PaymentClaim,
  RoomBed,
  StaffSalaryPayment,
  Subscription,
  Ticket,
} from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const currentMonth = getMonthKey();
    const now = new Date();

    const unreadNotifications = await Notification.countDocuments({
      userId: actor._id,
      isRead: false,
    });

    if (actor.role === "TENANT") {
      const [openSubs, recentClaims, activeTickets, pinnedNotices, depositEntries, openAcReadings] = await Promise.all([
        Subscription.find({ tenantId: actor._id }).sort({ cycleStart: -1 }).limit(6).lean(),
        PaymentClaim.find({ tenantId: actor._id }).sort({ createdAt: -1 }).limit(5).lean(),
        Ticket.find({
          tenantId: actor._id,
          status: { $in: ["OPEN", "IN_PROGRESS", "REOPENED"] },
        })
          .sort({ createdAt: -1 })
          .limit(5)
          .lean(),
        Announcement.find({
          isActive: true,
          $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
        })
          .sort({ isPinned: -1, createdAt: -1 })
          .limit(3)
          .lean(),
        LedgerEntry.find({
          tenantId: actor._id,
          accountBucket: "SECURITY_DEPOSIT",
        })
          .select("type direction amount occurredAt")
          .lean(),
        MeterReading.find({
          status: { $in: ["SENT", "PARTIALLY_PAID"] },
          "allocations.tenantId": actor._id,
        })
          .select("roomNumber periodLabel billingMonth allocations status")
          .sort({ createdAt: -1 })
          .limit(10)
          .lean(),
      ]);

      const unpaidAcBills = openAcReadings
        .map((r) => {
          const mine = (r.allocations || []).find((a) => String(a.tenantId) === String(actor._id));
          if (!mine || (mine.status || "UNPAID") !== "UNPAID" || Number(mine.amountPaise || 0) <= 0) {
            return null;
          }
          return {
            _id: String(r._id),
            roomNumber: r.roomNumber,
            periodLabel: r.periodLabel || r.billingMonth,
            amountPaise: Number(mine.amountPaise || 0),
          };
        })
        .filter(Boolean);
      const unpaidAcBillsTotalPaise = unpaidAcBills.reduce((s, b) => s + b.amountPaise, 0);

      const activeSubscription =
        openSubs.find((s) => s.status !== "CLOSED") || openSubs[0] || null;
      const outstandingBalance = openSubs.reduce(
        (sum, s) => sum + Math.max(0, Number(s.totalAmount || 0) - Number(s.paidAmount || 0)),
        0
      );

      const depCollected = depositEntries
        .filter((e) => e.type === "DEPOSIT_RECEIPT" && e.direction === "CREDIT")
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);
      const depRefunded = depositEntries
        .filter((e) => e.type === "DEPOSIT_REFUND" && e.direction === "DEBIT")
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);
      const depRetained = depositEntries
        .filter((e) => e.type === "ADJUSTMENT" && e.direction === "DEBIT")
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);
      const agreedDeposit = Number(actor.securityDeposit || 0);
      const hasReceipt = depositEntries.some((e) => e.type === "DEPOSIT_RECEIPT");
      const netHeld = hasReceipt
        ? Math.max(0, depCollected - depRefunded - depRetained)
        : actor.depositStatus === "PENDING_COLLECTION"
          ? 0
          : agreedDeposit;
      const depositStatus =
        actor.depositStatus && actor.depositStatus !== "NOT_APPLICABLE"
          ? actor.depositStatus
          : netHeld > 0
            ? "HELD"
            : agreedDeposit > 0 && !hasReceipt
              ? "PENDING_COLLECTION"
              : "NOT_APPLICABLE";

      const depositSummary = {
        agreedPaise: agreedDeposit,
        collectedPaise: depCollected,
        refundedPaise: depRefunded,
        retainedPaise: depRetained,
        netHeldPaise: netHeld,
        status: depositStatus,
        terms: actor.depositTerms || "",
        collectedAt: actor.depositCollectedAt || null,
        paymentMode: actor.depositPaymentMode || "",
        paymentRef: actor.depositPaymentRef || "",
        receivedBy: actor.depositReceivedBy || "",
      };

      return okResponse({
        role: "TENANT",
        unreadNotifications,
        activeSubscription,
        outstandingBalance,
        unpaidAcBillsCount: unpaidAcBills.length,
        unpaidAcBillsTotalPaise,
        unpaidAcBills,
        depositSummary,
        pinnedNotices,
        activeTickets,
        recentClaims,
      });
    }

    if (actor.role === "WARDEN") {
      const bScope = buildBuildingScopeFilter(actor, "buildingId");
      const [
        pendingWardenClaims,
        openTickets,
        beds,
        wardenCash,
        activeNotices,
        pendingAcReadingsCount,
        unpaidUtilityBillsCount,
      ] = await Promise.all([
        PaymentClaim.find({ paidTo: "WARDEN", status: "PENDING", ...bScope })
          .sort({ createdAt: 1 })
          .limit(10)
          .lean(),
        Ticket.find({
          ...buildTicketScopeFilter(actor),
          ...bScope,
          status: { $in: ["OPEN", "IN_PROGRESS", "REOPENED"] },
        })
          .sort({ urgency: -1, createdAt: -1 })
          .limit(10)
          .lean(),
        RoomBed.find(bScope).select("floor roomNumber bedNumber status buildingId").lean(),
        calculateWardenCashPosition({ wardenId: actor._id }),
        Announcement.find({
          isActive: true,
          $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
        })
          .sort({ isPinned: -1, createdAt: -1 })
          .limit(3)
          .lean(),
        MeterReading.countDocuments({
          status: { $in: ["PENDING_APPROVAL", "FLAGGED", "RECORDED"] },
          ...bScope,
        }),
        BuildingUtilityBill.countDocuments({ status: "UNPAID", ...bScope }),
      ]);

      const floorSummaryMap = new Map();
      for (const b of beds) {
        if (!floorSummaryMap.has(b.floor)) {
          floorSummaryMap.set(b.floor, { floor: b.floor, total: 0, occupied: 0, vacant: 0, reserved: 0 });
        }
        const f = floorSummaryMap.get(b.floor);
        f.total += 1;
        if (b.status === "OCCUPIED") f.occupied += 1;
        else if (b.status === "VACANT") f.vacant += 1;
        else if (b.status === "RESERVED") f.reserved += 1;
      }

      return okResponse({
        role: "WARDEN",
        unreadNotifications,
        pendingWardenClaims,
        openTickets,
        wardenCash,
        floorSummary: Array.from(floorSummaryMap.values()).sort((a, b) => a.floor - b.floor),
        activeNotices,
        pendingAcReadingsCount,
        unpaidUtilityBillsCount,
      });
    }

    // OWNER
    const { searchParams } = new URL(request.url);
    const requestedBuildingId = searchParams.get("buildingId") || null;
    const hasOwnerBuilding = requestedBuildingId && requestedBuildingId !== "ALL";
    if (hasOwnerBuilding && !mongoose.isValidObjectId(requestedBuildingId)) {
      throw new AppError("Invalid building ID.", 400, "INVALID_ID");
    }
    const ownerBFilter = hasOwnerBuilding
      ? { buildingId: new mongoose.Types.ObjectId(requestedBuildingId) }
      : {};

    const [
      ledgerMonthRows,
      openSubs,
      pendingClaimsCount,
      pendingClaimsOwnerCount,
      pendingClaimsWardenCount,
      beds,
      monthExpensesAgg,
      monthSalariesAgg,
      monthUtilityBills,
      wardenCash,
      privateEscalationsCount,
      urgentTicketsCount,
      flaggedMetersCount,
      pendingAcReadingsCount,
      pendingAcPaymentsCount,
      unpaidUtilityBillsCount,
    ] = await Promise.all([
      LedgerEntry.find({
        billingMonth: currentMonth,
        type: { $in: ["RENT_COLLECTION", "ELECTRICITY_COLLECTION", "REVERSAL"] },
        ...ownerBFilter,
      })
        .select("accountBucket type direction amount reversalOfEntryId description")
        .lean(),
      Subscription.find({ status: { $ne: "CLOSED" }, ...ownerBFilter })
        .populate("tenantId", "isDeleted")
        .select("tenantId totalAmount paidAmount status")
        .lean(),
      PaymentClaim.countDocuments({ status: "PENDING", ...ownerBFilter }),
      PaymentClaim.countDocuments({ status: "PENDING", paidTo: "OWNER", ...ownerBFilter }),
      PaymentClaim.countDocuments({ status: "PENDING", paidTo: "WARDEN", ...ownerBFilter }),
      RoomBed.find(ownerBFilter).select("status").lean(),
      Expense.aggregate([
        { $match: { billingMonth: currentMonth, approvalStatus: "APPROVED", ...ownerBFilter } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      StaffSalaryPayment.aggregate([
        { $match: { billingMonth: currentMonth, ...ownerBFilter } },
        { $group: { _id: null, total: { $sum: "$amountPaise" } } },
      ]),
      BuildingUtilityBill.find({
        periodStart: { $lte: currentMonth },
        periodEnd: { $gte: currentMonth },
        ...ownerBFilter,
      })
        .select("periodStart periodEnd billAmountPaise")
        .lean(),
      calculateWardenCashPosition(),
      Ticket.countDocuments({
        isPrivateToOwner: true,
        status: { $in: ["OPEN", "IN_PROGRESS", "REOPENED"] },
        ...ownerBFilter,
      }),
      Ticket.countDocuments({
        urgency: "URGENT",
        status: { $in: ["OPEN", "IN_PROGRESS", "REOPENED"] },
        ...ownerBFilter,
      }),
      MeterReading.countDocuments({
        status: "FLAGGED",
        ...ownerBFilter,
      }),
      MeterReading.countDocuments({
        status: { $in: ["PENDING_APPROVAL", "FLAGGED", "RECORDED"] },
        ...ownerBFilter,
      }),
      AcBillPaymentClaim.countDocuments({
        status: "PENDING",
        ...ownerBFilter,
      }),
      BuildingUtilityBill.countDocuments({
        status: "UNPAID",
        ...ownerBFilter,
      }),
    ]);

    const dashTypeById = new Map(ledgerMonthRows.map((e) => [String(e._id), e.type]));
    const dashMissingOrigIds = ledgerMonthRows
      .filter((e) => e.type === "REVERSAL" && e.reversalOfEntryId && !dashTypeById.has(String(e.reversalOfEntryId)))
      .map((e) => e.reversalOfEntryId);
    if (dashMissingOrigIds.length > 0) {
      const origs = await LedgerEntry.find({ _id: { $in: dashMissingOrigIds } }).select("type").lean();
      for (const o of origs) dashTypeById.set(String(o._id), o.type);
    }

    let ownerQrCollected = 0;
    let wardenQrCollected = 0;
    let rentCollectedMonth = 0;
    let acCollectedMonth = 0;
    for (const e of ledgerMonthRows) {
      const amt = Number(e.amount || 0);
      if ((e.type === "RENT_COLLECTION" || e.type === "ELECTRICITY_COLLECTION") && e.direction === "CREDIT") {
        if (e.accountBucket === "OWNER_UPI") ownerQrCollected += amt;
        if (e.accountBucket === "WARDEN_CASH") wardenQrCollected += amt;
        if (e.type === "RENT_COLLECTION") rentCollectedMonth += amt;
        if (e.type === "ELECTRICITY_COLLECTION") acCollectedMonth += amt;
      } else if (e.type === "REVERSAL" && e.direction === "DEBIT") {
        const origType = e.reversalOfEntryId ? dashTypeById.get(String(e.reversalOfEntryId)) : null;
        if (origType === "RENT_COLLECTION" || origType === "ELECTRICITY_COLLECTION") {
          if (e.accountBucket === "OWNER_UPI") ownerQrCollected -= amt;
          if (e.accountBucket === "WARDEN_CASH") wardenQrCollected -= amt;
          if (origType === "RENT_COLLECTION") rentCollectedMonth -= amt;
          if (origType === "ELECTRICITY_COLLECTION") acCollectedMonth -= amt;
        }
      }
    }
    ownerQrCollected = Math.max(0, ownerQrCollected);
    wardenQrCollected = Math.max(0, wardenQrCollected);
    rentCollectedMonth = Math.max(0, rentCollectedMonth);
    acCollectedMonth = Math.max(0, acCollectedMonth);

    const monthExpensesOnly = monthExpensesAgg[0]?.total || 0;
    const monthSalaries = monthSalariesAgg[0]?.total || 0;
    const monthUtilityProrated = monthUtilityBills.reduce((sum, ub) => {
      const covered = expandMonthRange(ub.periodStart, ub.periodEnd);
      const share = covered.length > 0 ? Math.round(Number(ub.billAmountPaise || 0) / covered.length) : Number(ub.billAmountPaise || 0);
      return sum + share;
    }, 0);
    const totalMonthlyOutflow = monthExpensesOnly + monthSalaries + monthUtilityProrated;

    const activeOpenSubs = openSubs.filter((s) => Boolean(s.tenantId && !s.tenantId.isDeleted));
    const totalOutstandingRent = activeOpenSubs.reduce(
      (s, sub) => s + Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0)),
      0
    );
    const overdueCount = activeOpenSubs.filter((s) => s.status === "OVERDUE").length;

    const totalBeds = beds.length;
    const occupiedBeds = beds.filter((b) => b.status === "OCCUPIED").length;
    const vacantBeds = beds.filter((b) => b.status === "VACANT").length;
    const reservedBeds = beds.filter((b) => b.status === "RESERVED").length;

    return okResponse({
      role: "OWNER",
      currentMonth,
      unreadNotifications,
      metrics: {
        totalRentCollected: rentCollectedMonth + acCollectedMonth,
        totalCollectedMonth: rentCollectedMonth + acCollectedMonth,
        rentCollectedMonth,
        acCollectedMonth,
        ownerQrCollected,
        wardenQrCollected,
        totalOutstandingRent,
        overdueCount,
        pendingClaimsCount,
        pendingClaimsOwnerCount,
        pendingClaimsWardenCount,
        totalBeds,
        occupiedBeds,
        vacantBeds,
        reservedBeds,
        totalExpenses: monthExpensesOnly,
        monthSalaries,
        monthUtilityProrated,
        totalMonthlyOutflow,
        wardenCashPosition: wardenCash.cashPosition,
        privateEscalationsCount,
        urgentTicketsCount,
        flaggedMetersCount,
        pendingAcReadingsCount,
        pendingAcPaymentsCount,
        unpaidUtilityBillsCount,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
