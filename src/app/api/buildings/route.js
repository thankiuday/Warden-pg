import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { connectDB } from "@/lib/db.js";
import { rupeesToPaise } from "@/lib/money.js";
import { requireRole } from "@/lib/rbac.js";
import { listBuildingsWithStats } from "@/lib/services/buildingService.js";
import { createBuildingSchema } from "@/lib/validators.js";
import { Building } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const includeArchived = actor.role === "OWNER" && searchParams.get("includeArchived") === "true";

    const assignedIds =
      actor.role === "WARDEN" && Array.isArray(actor.assignedBuildingIds) && actor.assignedBuildingIds.length > 0
        ? actor.assignedBuildingIds
        : null;

    const buildings = await listBuildingsWithStats({
      buildingIds: assignedIds,
      includeArchived,
    });

    return okResponse({ buildings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();
    const parsed = createBuildingSchema.parse(body);

    await connectDB();

    const dup = await Building.findOne({ code: parsed.code }).lean();
    if (dup) {
      throw new AppError(
        `Building code "${parsed.code}" is already in use by ${dup.name}.`,
        409,
        "DUPLICATE_BUILDING_CODE"
      );
    }

    const building = await Building.create({
      name: parsed.name,
      code: parsed.code,
      address: parsed.address || "",
      city: parsed.city || "",
      landmark: parsed.landmark || "",
      totalFloors: parsed.totalFloors,
      genderPolicy: parsed.genderPolicy,
      notes: parsed.notes || "",
      wifiSsid: parsed.wifiSsid || "",
      wifiPassword: parsed.wifiPassword || "",
      electricityRatePerUnitPaise:
        parsed.electricityRateRupees !== undefined &&
        parsed.electricityRateRupees !== null &&
        parsed.electricityRateRupees !== ""
          ? rupeesToPaise(parsed.electricityRateRupees)
          : null,
      electricityFreeUnitsPerRoom:
        parsed.electricityFreeUnitsPerRoom !== undefined &&
        parsed.electricityFreeUnitsPerRoom !== null &&
        parsed.electricityFreeUnitsPerRoom !== ""
          ? Number(parsed.electricityFreeUnitsPerRoom)
          : null,
      electricitySharingPolicy: parsed.electricitySharingPolicy || "",
      utilityBillingCycle: parsed.utilityBillingCycle || "BI_MONTHLY",
      houseRules: Array.isArray(parsed.houseRules)
        ? parsed.houseRules.filter(Boolean)
        : [],
      status: "ACTIVE",
      createdBy: actor._id,
    });

    await recordAuditLog({
      actor,
      action: "BUILDING_CREATED",
      entityType: "Building",
      entityId: building._id,
      summary: `Created building ${building.name} (${building.code}, ${building.totalFloors} floor(s), ${building.genderPolicy})`,
      request,
    });

    return okResponse(
      { building: { ...building.toObject(), _id: String(building._id) } },
      `Building "${building.name}" created`,
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
