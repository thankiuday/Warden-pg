import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { monthKeySchema } from "@/lib/validators.js";
import { generateMonthlyWorkbookBuffer } from "@/lib/excel.js";
import { getMonthKey, istDateToUtcEnd, istDateToUtcStart } from "@/lib/ist.js";
import { calculateWardenCashPosition } from "@/lib/services/wardenCashService.js";
import { getDepositsOverview } from "@/lib/services/depositService.js";
import {
  Expense,
  LedgerEntry,
  RoomBed,
  Subscription,
  TenantStay,
  Ticket,
  User,
} from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { searchParams } = new URL(request.url);
    const billingMonth = monthKeySchema.parse(searchParams.get("billingMonth") || getMonthKey());
    const format = searchParams.get("format") || "json";
    const buildingId = searchParams.get("buildingId") || null;
    const hasBuilding = buildingId && buildingId !== "ALL";
    if (hasBuilding && !mongoose.isValidObjectId(buildingId)) {
      throw new AppError("Invalid building ID.", 400, "INVALID_ID");
    }
    const bFilter = hasBuilding ? { buildingId: new mongoose.Types.ObjectId(buildingId) } : {};
    const uFilter = hasBuilding ? { currentBuildingId: new mongoose.Types.ObjectId(buildingId) } : {};

    if (format === "xlsx") {
      const buffer = await generateMonthlyWorkbookBuffer(billingMonth, hasBuilding ? buildingId : null);
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="warden-pg-report-${billingMonth}.xlsx"`,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const [yearStr, monthStr] = billingMonth.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const monthStart = istDateToUtcStart(year, month, 1);
    const endDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthEnd = istDateToUtcEnd(year, month, endDays);

    const [
      collectionsAgg,
      subscriptions,
      expenses,
      beds,
      depositHolders,
      checkouts,
      tickets,
      wardenCash,
      depositsOverview,
    ] = await Promise.all([
      LedgerEntry.aggregate([
        {
          $match: {
            billingMonth,
            type: { $in: ["RENT_COLLECTION", "ELECTRICITY_COLLECTION"] },
            direction: "CREDIT",
          },
        },
        { $group: { _id: "$accountBucket", total: { $sum: "$amount" }, count: { $sum: 1 } } },
      ]),
      Subscription.find({ billingMonth, ...bFilter })
        .populate("tenantId", "name phone")
        .lean(),
      Expense.find({ billingMonth, ...bFilter }).lean(),
      RoomBed.find(bFilter).lean(),
      User.find({ role: "TENANT", status: "ACTIVE", isDeleted: { $ne: true }, ...uFilter })
        .select("name phone buildingName roomNumber bedNumber securityDeposit")
        .lean(),
      TenantStay.find({
        status: "CHECKED_OUT",
        checkOutDate: { $gte: monthStart, $lte: monthEnd },
        ...bFilter,
      })
        .populate("tenantId", "name phone")
        .lean(),
      Ticket.find({ monthKey: billingMonth, ...bFilter }).lean(),
      calculateWardenCashPosition(),
      getDepositsOverview({ actor, buildingId: buildingId || "ALL" }),
    ]);

    const outstandingList = subscriptions
      .map((s) => ({
        ...s,
        outstanding: Math.max(0, Number(s.totalAmount || 0) - Number(s.paidAmount || 0)),
      }))
      .filter((s) => s.outstanding > 0);

    const depositLiabilities = depositsOverview?.summary?.totalHeld ?? 0;
    const depositHoldersCount = depositsOverview?.summary?.heldCount ?? 0;

    const ticketStats = {
      total: tickets.length,
      open: tickets.filter((t) => t.status === "OPEN").length,
      inProgress: tickets.filter((t) => t.status === "IN_PROGRESS").length,
      resolved: tickets.filter((t) => t.status === "RESOLVED").length,
      reopened: tickets.filter((t) => t.status === "REOPENED").length,
      urgent: tickets.filter((t) => t.urgency === "URGENT").length,
    };

    const occupancy = {
      total: beds.length,
      occupied: beds.filter((b) => b.status === "OCCUPIED").length,
      vacant: beds.filter((b) => b.status === "VACANT").length,
      reserved: beds.filter((b) => b.status === "RESERVED").length,
      maintenance: beds.filter((b) => b.status === "MAINTENANCE").length,
    };

    const totalExpensesApproved = expenses
      .filter((e) => e.approvalStatus === "APPROVED")
      .reduce((s, e) => s + Number(e.amount || 0), 0);

    return okResponse({
      billingMonth,
      collections: collectionsAgg,
      outstandingList,
      totalOutstanding: outstandingList.reduce((s, x) => s + x.outstanding, 0),
      totalExpensesApproved,
      expensesCount: expenses.length,
      wardenCash,
      occupancy,
      depositLiabilities,
      depositHoldersCount,
      checkouts,
      ticketStats,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
