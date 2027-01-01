import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { expandMonthRange } from "@/lib/excel/helpers.js";
import { getMonthKey } from "@/lib/ist.js";
import { requireRole } from "@/lib/rbac.js";
import { monthKeySchema } from "@/lib/validators.js";
import {
  AcBillPaymentClaim,
  Building,
  BuildingUtilityBill,
  Expense,
  LedgerEntry,
  RoomBed,
  StaffSalaryPayment,
} from "@/models/index.js";

export const dynamic = "force-dynamic";

/**
 * Owner-only building-wise Profit & Loss report.
 */
export async function GET(request) {
  try {
    await requireRole(request, ["OWNER"]);
    const { searchParams } = new URL(request.url);
    const billingMonth = monthKeySchema.parse(searchParams.get("billingMonth") || getMonthKey());

    const [buildings, bedsAgg, rentLedgerRows, acAgg, utilityBills, expAgg, salAgg] = await Promise.all([
      Building.find({ status: { $ne: "ARCHIVED" } }).select("name code").sort({ name: 1 }).lean(),
      RoomBed.aggregate([
        {
          $group: {
            _id: "$buildingId",
            totalBeds: { $sum: 1 },
            occupiedBeds: { $sum: { $cond: [{ $eq: ["$status", "OCCUPIED"] }, 1, 0] } },
          },
        },
      ]),
      LedgerEntry.find({
        billingMonth,
        type: { $in: ["RENT_COLLECTION", "ELECTRICITY_COLLECTION", "REVERSAL"] },
      })
        .select("buildingId type direction amount reversalOfEntryId description")
        .lean(),
      AcBillPaymentClaim.aggregate([
        { $match: { billingMonth, status: "APPROVED" } },
        { $group: { _id: "$buildingId", total: { $sum: "$amountPaidPaise" } } },
      ]),
      BuildingUtilityBill.find({
        periodStart: { $lte: billingMonth },
        periodEnd: { $gte: billingMonth },
      }).lean(),
      Expense.aggregate([
        { $match: { billingMonth, approvalStatus: "APPROVED" } },
        { $group: { _id: "$buildingId", total: { $sum: "$amount" } } },
      ]),
      StaffSalaryPayment.aggregate([
        { $match: { billingMonth } },
        { $group: { _id: "$buildingId", total: { $sum: "$amountPaise" } } },
      ]),
    ]);

    // Resolve original types for REVERSAL entries (even if original was in another month)
    const entryTypeById = new Map(rentLedgerRows.map((e) => [String(e._id), e.type]));
    const missingOrigIds = rentLedgerRows
      .filter((e) => e.type === "REVERSAL" && e.reversalOfEntryId && !entryTypeById.has(String(e.reversalOfEntryId)))
      .map((e) => e.reversalOfEntryId);
    if (missingOrigIds.length > 0) {
      const origs = await LedgerEntry.find({ _id: { $in: missingOrigIds } }).select("type").lean();
      for (const o of origs) entryTypeById.set(String(o._id), o.type);
    }

    const toMap = (arr) => new Map(arr.map((r) => [String(r._id || "UNASSIGNED"), Number(r.total || 0)]));
    const bedMap = new Map(bedsAgg.map((r) => [String(r._id || "UNASSIGNED"), r]));
    const rentMap = new Map();
    const acLedgerMap = new Map();
    for (const e of rentLedgerRows) {
      const k = String(e.buildingId || "UNASSIGNED");
      if (e.type === "RENT_COLLECTION" && e.direction === "CREDIT") {
        rentMap.set(k, (rentMap.get(k) || 0) + Number(e.amount || 0));
      } else if (e.type === "ELECTRICITY_COLLECTION" && e.direction === "CREDIT") {
        acLedgerMap.set(k, (acLedgerMap.get(k) || 0) + Number(e.amount || 0));
      } else if (e.type === "REVERSAL" && e.direction === "DEBIT") {
        const origType = e.reversalOfEntryId ? entryTypeById.get(String(e.reversalOfEntryId)) : null;
        if (origType === "RENT_COLLECTION" || (!origType && /rent/i.test(e.description || ""))) {
          rentMap.set(k, (rentMap.get(k) || 0) - Number(e.amount || 0));
        } else if (origType === "ELECTRICITY_COLLECTION" || (!origType && /electricity|ac /i.test(e.description || ""))) {
          acLedgerMap.set(k, (acLedgerMap.get(k) || 0) - Number(e.amount || 0));
        }
      }
    }
    const acClaimMap = toMap(acAgg);
    const acMap = new Map();
    for (const k of new Set([...acClaimMap.keys(), ...acLedgerMap.keys()])) {
      acMap.set(k, Math.max(0, Math.max(acClaimMap.get(k) || 0, acLedgerMap.get(k) || 0)));
    }
    const expMap = toMap(expAgg);
    const salMap = toMap(salAgg);

    const utilMap = new Map();
    for (const ub of utilityBills) {
      const k = String(ub.buildingId || "UNASSIGNED");
      // Prorate multi-month utility bills evenly across covered months (matches Reports & Excel)
      const covered = expandMonthRange(ub.periodStart, ub.periodEnd);
      const share =
        covered.length > 0
          ? Math.round(Number(ub.billAmountPaise || 0) / covered.length)
          : Number(ub.billAmountPaise || 0);
      utilMap.set(k, (utilMap.get(k) || 0) + share);
    }

    const buildRow = (k, buildingName, code) => {
      const bed = bedMap.get(k) || { totalBeds: 0, occupiedBeds: 0 };
      const rentPaise = Math.max(0, rentMap.get(k) || 0);
      const acPaise = Math.max(0, acMap.get(k) || 0);
      const utilityPaise = utilMap.get(k) || 0;
      const expensesPaise = expMap.get(k) || 0;
      const salariesPaise = salMap.get(k) || 0;
      const totalIncomePaise = rentPaise + acPaise;
      const totalOutflowPaise = utilityPaise + expensesPaise + salariesPaise;
      return {
        buildingId: k === "UNASSIGNED" ? null : k,
        buildingName,
        code,
        occupancyPct: bed.totalBeds > 0 ? Math.round((bed.occupiedBeds / bed.totalBeds) * 100) : 0,
        occupiedBeds: bed.occupiedBeds,
        totalBeds: bed.totalBeds,
        rentPaise,
        acPaise,
        totalIncomePaise,
        utilityPaise,
        expensesPaise,
        salariesPaise,
        totalOutflowPaise,
        netProfitPaise: totalIncomePaise - totalOutflowPaise,
      };
    };

    const rows = buildings.map((b) => buildRow(String(b._id), b.name, b.code));
    // Include unassigned/shared entries so totals never silently drop buildingId: null records
    const hasUnassigned =
      (rentMap.get("UNASSIGNED") || 0) !== 0 ||
      (acMap.get("UNASSIGNED") || 0) !== 0 ||
      (utilMap.get("UNASSIGNED") || 0) !== 0 ||
      (expMap.get("UNASSIGNED") || 0) !== 0 ||
      (salMap.get("UNASSIGNED") || 0) !== 0;
    if (hasUnassigned) {
      rows.push(buildRow("UNASSIGNED", "Shared / Unassigned", "SHARED"));
    }

    const totals = rows.reduce(
      (acc, r) => ({
        rentPaise: acc.rentPaise + r.rentPaise,
        acPaise: acc.acPaise + r.acPaise,
        totalIncomePaise: acc.totalIncomePaise + r.totalIncomePaise,
        utilityPaise: acc.utilityPaise + r.utilityPaise,
        expensesPaise: acc.expensesPaise + r.expensesPaise,
        salariesPaise: acc.salariesPaise + r.salariesPaise,
        totalOutflowPaise: acc.totalOutflowPaise + r.totalOutflowPaise,
        netProfitPaise: acc.netProfitPaise + r.netProfitPaise,
      }),
      {
        rentPaise: 0,
        acPaise: 0,
        totalIncomePaise: 0,
        utilityPaise: 0,
        expensesPaise: 0,
        salariesPaise: 0,
        totalOutflowPaise: 0,
        netProfitPaise: 0,
      }
    );

    return okResponse({ billingMonth, rows, totals });
  } catch (err) {
    return handleApiError(err);
  }
}
