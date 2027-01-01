import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { formatBillingPeriodLabel, getDefaultUtilityPeriod, parseIstDateString } from "@/lib/ist.js";
import { formatINR, rupeesToPaise } from "@/lib/money.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter, requireRole } from "@/lib/rbac.js";
import { cleanupUploadedFile, saveUploadedFile } from "@/lib/upload.js";
import { buildingUtilityBillSchema } from "@/lib/validators.js";
import {
  AcBillPaymentClaim,
  Building,
  BuildingUtilityBill,
} from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const buildingId = searchParams.get("buildingId") || null;

    const bScope = buildBuildingScopeFilter(actor, "buildingId", buildingId);
    const assignedIds =
      actor.role === "WARDEN" &&
      Array.isArray(actor.assignedBuildingIds) &&
      actor.assignedBuildingIds.length > 0
        ? actor.assignedBuildingIds
        : null;
    const buildingQuery = { status: { $ne: "ARCHIVED" } };
    if (assignedIds) buildingQuery._id = { $in: assignedIds };

    const [bills, buildings, acApprovedAgg] = await Promise.all([
      BuildingUtilityBill.find(bScope)
        .select("+localPhotoPath")
        .populate("recordedBy", "name role")
        .populate("updatedBy", "name role")
        .sort({ periodStart: -1, createdAt: -1 })
        .limit(100)
        .lean(),
      Building.find(buildingQuery)
        .select("name code utilityBillingCycle")
        .sort({ isDefault: -1, name: 1 })
        .lean(),
      AcBillPaymentClaim.aggregate([
        { $match: { status: "APPROVED", ...buildBuildingScopeFilter(actor, "buildingId", buildingId, { asObjectId: true }) } },
        { $group: { _id: null, total: { $sum: "$amountPaidPaise" } } },
      ]),
    ]);

    const mappedBills = bills.map((b) => ({
      ...b,
      _id: String(b._id),
      buildingId: String(b.buildingId),
      hasPhoto: Boolean(b.localPhotoPath || b.cloudinaryUrl),
      photoUrl: b.localPhotoPath || b.cloudinaryUrl ? `/api/files/utility-bills/${b._id}` : "",
      localPhotoPath: undefined,
    }));

    const totalBilledPaise = mappedBills.reduce((s, b) => s + Number(b.billAmountPaise || 0), 0);
    const paidPaise = mappedBills
      .filter((b) => b.status === "PAID")
      .reduce((s, b) => s + Number(b.billAmountPaise || 0), 0);
    const unpaidPaise = totalBilledPaise - paidPaise;
    const acCollectedPaise = Number(acApprovedAgg[0]?.total || 0);

    return okResponse({
      bills: mappedBills,
      buildings: buildings.map((b) => {
        const cycle = b.utilityBillingCycle || "BI_MONTHLY";
        return {
          _id: String(b._id),
          name: b.name,
          code: b.code,
          utilityBillingCycle: cycle,
          defaultPeriod: getDefaultUtilityPeriod(cycle),
        };
      }),
      summary: {
        totalBilledPaise,
        paidPaise,
        unpaidPaise,
        acCollectedPaise,
        netPgAbsorbedPaise: Math.max(0, totalBilledPaise - acCollectedPaise),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const contentType = request.headers.get("content-type") || "";
    let payload;
    let file = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      payload = Object.fromEntries(fd.entries());
      const f = fd.get("billPhoto");
      if (f && typeof f === "object" && f.size > 0) {
        file = f;
      }
    } else {
      payload = await request.json();
    }

    const parsed = buildingUtilityBillSchema.parse(payload);
    assertCanAccessBuilding(actor, parsed.buildingId);

    const building = await Building.findById(parsed.buildingId).lean();
    if (!building) {
      throw new AppError("Building not found.", 404, "NOT_FOUND");
    }

    const dup = await BuildingUtilityBill.findOne({
      buildingId: building._id,
      periodStart: parsed.periodStart,
      periodEnd: parsed.periodEnd,
    }).lean();
    if (dup) {
      throw new AppError(
        `Utility bill for ${building.name} (${formatBillingPeriodLabel(parsed.periodStart, parsed.periodEnd)}) already exists.`,
        409,
        "DUPLICATE_UTILITY_BILL"
      );
    }

    let savedFile = null;
    if (file) {
      savedFile = await saveUploadedFile({
        file,
        category: "utility-bill",
        monthKey: parsed.periodEnd,
        allowPdf: true,
      });
    }

    const periodLabel = formatBillingPeriodLabel(parsed.periodStart, parsed.periodEnd);
    const billAmountPaise = rupeesToPaise(parsed.billAmountRupees);
    const totalUnits =
      parsed.totalUnits === "" || parsed.totalUnits === null || parsed.totalUnits === undefined
        ? null
        : Number(parsed.totalUnits);
    const dueDate = parsed.dueDate ? parseIstDateString(parsed.dueDate) : null;

    try {
      const bill = await BuildingUtilityBill.create({
        buildingId: building._id,
        buildingName: building.name,
        billingCycle: parsed.billingCycle,
        periodStart: parsed.periodStart,
        periodEnd: parsed.periodEnd,
        periodLabel,
        totalUnits,
        billAmountPaise,
        dueDate,
        status: parsed.status,
        paidAt: parsed.status === "PAID" ? new Date() : null,
        paymentRef: parsed.paymentRef || "",
        notes: parsed.notes || "",
        localPhotoPath: savedFile?.relativePath || "",
        cloudinaryUrl: savedFile?.cloudinaryUrl || "",
        cloudinaryPublicId: savedFile?.cloudinaryPublicId || "",
        mimeType: savedFile?.mimeType || "",
        fileSize: savedFile?.fileSize || 0,
        recordedBy: actor._id,
      });

      await recordAuditLog({
        actor,
        action: "UTILITY_BILL_RECORDED",
        entityType: "BuildingUtilityBill",
        entityId: bill._id,
        summary: `Logged building electricity bill for ${building.name} (${periodLabel}): ${formatINR(billAmountPaise)}`,
        request,
      });

      return okResponse(
        {
          bill: {
            ...bill.toObject(),
            _id: String(bill._id),
            buildingId: String(bill.buildingId),
            hasPhoto: Boolean(savedFile),
            photoUrl: savedFile ? `/api/files/utility-bills/${bill._id}` : "",
            localPhotoPath: undefined,
          },
        },
        `Building bill saved (${periodLabel})`,
        201
      );
    } catch (err) {
      if (savedFile) await cleanupUploadedFile(savedFile);
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
