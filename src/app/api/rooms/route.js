import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, requireRole } from "@/lib/rbac.js";
import { createBedSchema } from "@/lib/validators.js";
import { rupeesToPaise } from "@/lib/money.js";
import { recordAuditLog } from "@/lib/audit.js";
import { Building, Room, RoomBed } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const requestedBuildingId = searchParams.get("buildingId") || null;
    const floorParam = searchParams.get("floor");
    const roomType = searchParams.get("roomType");
    const status = searchParams.get("status");

    const filter = buildBuildingScopeFilter(actor, "buildingId", requestedBuildingId);
    if (floorParam !== null && floorParam !== "" && floorParam !== "ALL") {
      filter.floor = Number(floorParam);
    }
    if (roomType && roomType !== "ALL") filter.roomType = roomType;
    if (status && status !== "ALL") filter.status = status;

    const assignedIds =
      actor.role === "WARDEN" && Array.isArray(actor.assignedBuildingIds) && actor.assignedBuildingIds.length > 0
        ? actor.assignedBuildingIds
        : null;
    const bFilter = { status: { $ne: "ARCHIVED" } };
    if (assignedIds) bFilter._id = { $in: assignedIds };

    const [beds, buildings] = await Promise.all([
      RoomBed.find(filter)
        .populate("currentTenantId", "name phone status monthlyRent joiningDate")
        .populate("buildingId", "name code genderPolicy")
        .sort({ floor: 1, roomNumber: 1, bedNumber: 1 })
        .lean(),
      Building.find(bFilter)
        .select("name code genderPolicy totalFloors status")
        .sort({ isDefault: -1, name: 1 })
        .lean(),
    ]);

    const sanitized = beds.map((b) => ({
      ...b,
      _id: String(b._id),
      buildingId: b.buildingId?._id ? String(b.buildingId._id) : b.buildingId ? String(b.buildingId) : null,
      buildingName: b.buildingId?.name || "",
      buildingCode: b.buildingId?.code || "",
      buildingGenderPolicy: b.buildingId?.genderPolicy || "",
      roomId: b.roomId ? String(b.roomId) : null,
      currentTenant: b.currentTenantId
        ? {
            _id: String(b.currentTenantId._id),
            name: b.currentTenantId.name,
            phone: actor.role === "OWNER" ? b.currentTenantId.phone : undefined,
            status: b.currentTenantId.status,
            monthlyRent: b.currentTenantId.monthlyRent,
            joiningDate: b.currentTenantId.joiningDate,
          }
        : null,
      currentTenantId: b.currentTenantId ? String(b.currentTenantId._id) : null,
    }));

    return okResponse({
      beds: sanitized,
      buildings: buildings.map((b) => ({ ...b, _id: String(b._id) })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();
    const parsed = createBedSchema.parse(body);

    let buildingId = parsed.buildingId || null;
    let roomId = parsed.roomId || null;

    if (!buildingId) {
      const def =
        (await Building.findOne({ isDefault: true }).select("_id").lean()) ||
        (await Building.findOne({ status: { $ne: "ARCHIVED" } }).sort({ createdAt: 1 }).select("_id").lean());
      buildingId = def?._id || null;
    }

    if (buildingId && !roomId) {
      let room = await Room.findOne({ buildingId, roomNumber: parsed.roomNumber });
      if (!room) {
        room = await Room.create({
          buildingId,
          floor: parsed.floor,
          roomNumber: parsed.roomNumber,
          sharingType: parsed.sharingType,
          roomType: parsed.roomType || "NON_AC",
          baseRent: rupeesToPaise(parsed.baseRentRupees),
          status: "ACTIVE",
        });
      }
      roomId = room._id;
    }

    const dupFilter = roomId
      ? { roomId, bedNumber: parsed.bedNumber }
      : { roomNumber: parsed.roomNumber, bedNumber: parsed.bedNumber };
    const existing = await RoomBed.findOne(dupFilter).lean();
    if (existing) {
      throw new AppError(
        `Room ${parsed.roomNumber} Bed ${parsed.bedNumber} already exists.`,
        409,
        "DUPLICATE_BED"
      );
    }

    const bed = await RoomBed.create({
      buildingId,
      roomId,
      floor: parsed.floor,
      roomNumber: parsed.roomNumber,
      bedNumber: parsed.bedNumber,
      sharingType: parsed.sharingType,
      roomType: parsed.roomType || "NON_AC",
      baseRent: rupeesToPaise(parsed.baseRentRupees),
      status: parsed.status || "VACANT",
    });

    await recordAuditLog({
      actor,
      action: "BED_CREATED",
      entityType: "RoomBed",
      entityId: bed._id,
      summary: `Created Floor ${bed.floor} Room ${bed.roomNumber} Bed ${bed.bedNumber}`,
      request,
    });

    return okResponse({ bed }, "Bed created", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
