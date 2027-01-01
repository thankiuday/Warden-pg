import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { monthKeySchema } from "@/lib/validators.js";
import { generateExportWorkbookBuffer } from "@/lib/excel.js";
import { expandMonthRange } from "@/lib/excel/helpers.js";
import { getMonthKey, istDateToUtcEnd, istDateToUtcStart } from "@/lib/ist.js";
import { calculateWardenCashPosition } from "@/lib/services/wardenCashService.js";
import { getDepositsOverview } from "@/lib/services/depositService.js";
import {
  AcBillPaymentClaim,
  BuildingUtilityBill,
  Expense,
  LedgerEntry,
  RoomBed,
  StaffSalaryPayment,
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
      const dataset = searchParams.get("dataset") || "master";
      const range = searchParams.get("range") || "month";
      const startMonth = searchParams.get("startMonth") || null;
      const endMonth = searchParams.get("endMonth") || null;
      const { buffer, fileName } = await generateExportWorkbookBuffer({
        dataset,
        range,
        billingMonth,
        startMonth,
        endMonth,
        buildingId: hasBuilding ? buildingId : null,
      });
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${fileName}"`,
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
      ledgerRows,
      subscriptions,
      expenses,
      salariesAgg,
      beds,
      depositHolders,
      checkouts,
      tickets,
      wardenCash,
      depositsOverview,
      utilityBills,
      acPaymentsAgg,
    ] = await Promise.all([
      LedgerEntry.find({
        billingMonth,
        type: { $in: ["RENT_COLLECTION", "ELECTRICITY_COLLECTION", "REVERSAL"] },
        ...bFilter,
      })
        .select("accountBucket type direction amount reversalOfEntryId description")
        .lean(),
      Subscription.find({ billingMonth, ...bFilter })
        .populate("tenantId", "name phone isDeleted")
        .lean(),
      Expense.find({ billingMonth, ...bFilter }).lean(),
      StaffSalaryPayment.aggregate([
        { $match: { billingMonth, ...bFilter } },
        { $group: { _id: null, total: { $sum: "$amountPaise" } } },
      ]),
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
      BuildingUtilityBill.find({
        periodStart: { $lte: billingMonth },
        periodEnd: { $gte: billingMonth },
        ...bFilter,
      }).lean(),
      AcBillPaymentClaim.aggregate([
        { $match: { billingMonth, status: "APPROVED", ...bFilter } },
        { $group: { _id: null, total: { $sum: "$amountPaidPaise" }, count: { $sum: 1 } } },
      ]),
    ]);

    const repTypeById = new Map(ledgerRows.map((e) => [String(e._id), e.type]));
    const repMissingIds = ledgerRows
      .filter((e) => e.type === "REVERSAL" && e.reversalOfEntryId && !repTypeById.has(String(e.reversalOfEntryId)))
      .map((e) => e.reversalOfEntryId);
    if (repMissingIds.length > 0) {
      const origs = await LedgerEntry.find({ _id: { $in: repMissingIds } }).select("type").lean();
      for (const o of origs) repTypeById.set(String(o._id), o.type);
    }

    const bucketTotals = new Map();
    const typeTotals = new Map();
    const bump = (map, key, amt) => {
      const prev = map.get(key) || { _id: key, total: 0, count: 0 };
      prev.total += amt;
      if (amt > 0) prev.count += 1;
      map.set(key, prev);
    };
    for (const e of ledgerRows) {
      const amt = Number(e.amount || 0);
      if ((e.type === "RENT_COLLECTION" || e.type === "ELECTRICITY_COLLECTION") && e.direction === "CREDIT") {
        bump(bucketTotals, e.accountBucket, amt);
        bump(typeTotals, e.type, amt);
      } else if (e.type === "REVERSAL" && e.direction === "DEBIT") {
        const origType = e.reversalOfEntryId ? repTypeById.get(String(e.reversalOfEntryId)) : null;
        if (origType === "RENT_COLLECTION" || origType === "ELECTRICITY_COLLECTION") {
          bump(bucketTotals, e.accountBucket, -amt);
          bump(typeTotals, origType, -amt);
        }
      }
    }
    const collectionsAgg = Array.from(bucketTotals.values()).map((x) => ({ ...x, total: Math.max(0, x.total) }));
    const collectionsByTypeAgg = Array.from(typeTotals.values()).map((x) => ({ ...x, total: Math.max(0, x.total) }));
    const totalSalaries = Number(salariesAgg[0]?.total || 0);
    const proratedUtilityBilledPaise = utilityBills.reduce((s, b) => {
      const covered = expandMonthRange(b.periodStart, b.periodEnd);
      const share = covered.length > 0 ? Math.round(Number(b.billAmountPaise || 0) / covered.length) : Number(b.billAmountPaise || 0);
      return s + share;
    }, 0);

    const outstandingList = subscriptions
      .filter((s) => Boolean(s.tenantId && !s.tenantId.isDeleted))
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
      collectionsByType: collectionsByTypeAgg,
      outstandingList,
      totalOutstanding: outstandingList.reduce((s, x) => s + x.outstanding, 0),
      totalExpensesApproved,
      totalSalaries,
      expensesCount: expenses.length,
      wardenCash,
      occupancy,
      depositLiabilities,
      depositHoldersCount,
      checkouts,
      ticketStats,
      utilityBillsSummary: {
        count: utilityBills.length,
        totalBilledPaise: utilityBills.reduce((s, b) => s + Number(b.billAmountPaise || 0), 0),
        proratedBilledPaise: proratedUtilityBilledPaise,
        unpaidPaise: utilityBills
          .filter((b) => b.status === "UNPAID")
          .reduce((s, b) => s + Number(b.billAmountPaise || 0), 0),
      },
      acBillsSummary: {
        approvedCount: Number(acPaymentsAgg[0]?.count || 0),
        approvedTotalPaise: Number(acPaymentsAgg[0]?.total || 0),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
