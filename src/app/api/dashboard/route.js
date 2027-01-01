import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, buildTicketScopeFilter, requireAuth } from "@/lib/rbac.js";
import { getMonthKey } from "@/lib/ist.js";
import { calculateWardenCashPosition } from "@/lib/services/wardenCashService.js";
import {
  Announcement,
  Expense,
  LedgerEntry,
  Notification,
  PaymentClaim,
  RoomBed,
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
      const [openSubs, recentClaims, activeTickets, pinnedNotices, depositEntries] = await Promise.all([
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
      ]);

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
      ledgerMonthAgg,
      openSubs,
      pendingClaimsCount,
      pendingClaimsOwnerCount,
      pendingClaimsWardenCount,
      beds,
      monthExpensesAgg,
      wardenCash,
      privateEscalationsCount,
      urgentTicketsCount,
      flaggedMetersCount,
    ] = await Promise.all([
      LedgerEntry.aggregate([
        {
          $match: {
            billingMonth: currentMonth,
            type: { $in: ["RENT_COLLECTION", "ELECTRICITY_COLLECTION"] },
            direction: "CREDIT",
          },
        },
        {
          $group: {
            _id: "$accountBucket",
            total: { $sum: "$amount" },
          },
        },
      ]),
      Subscription.find({ status: { $ne: "CLOSED" }, ...ownerBFilter })
        .select("totalAmount paidAmount status")
        .lean(),
      PaymentClaim.countDocuments({ status: "PENDING", ...ownerBFilter }),
      PaymentClaim.countDocuments({ status: "PENDING", paidTo: "OWNER", ...ownerBFilter }),
      PaymentClaim.countDocuments({ status: "PENDING", paidTo: "WARDEN", ...ownerBFilter }),
      RoomBed.find(ownerBFilter).select("status").lean(),
      Expense.aggregate([
        { $match: { billingMonth: currentMonth, approvalStatus: "APPROVED", ...ownerBFilter } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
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
      // Count flagged meters
      (await import("@/models/index.js")).MeterReading.countDocuments({
        status: "FLAGGED",
        ...ownerBFilter,
      }),
    ]);

    let ownerQrCollected = 0;
    let wardenQrCollected = 0;
    for (const row of ledgerMonthAgg) {
      if (row._id === "OWNER_UPI") ownerQrCollected += row.total;
      if (row._id === "WARDEN_CASH") wardenQrCollected += row.total;
    }

    const totalOutstandingRent = openSubs.reduce(
      (s, sub) => s + Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0)),
      0
    );
    const overdueCount = openSubs.filter((s) => s.status === "OVERDUE").length;

    const totalBeds = beds.length;
    const occupiedBeds = beds.filter((b) => b.status === "OCCUPIED").length;
    const vacantBeds = beds.filter((b) => b.status === "VACANT").length;
    const reservedBeds = beds.filter((b) => b.status === "RESERVED").length;

    return okResponse({
      role: "OWNER",
      currentMonth,
      unreadNotifications,
      metrics: {
        totalRentCollected: ownerQrCollected + wardenQrCollected,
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
        totalExpenses: monthExpensesAgg[0]?.total || 0,
        wardenCashPosition: wardenCash.cashPosition,
        privateEscalationsCount,
        urgentTicketsCount,
        flaggedMetersCount,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
