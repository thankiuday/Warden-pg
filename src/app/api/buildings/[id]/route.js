import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { connectDB } from "@/lib/db.js";
import { rupeesToPaise } from "@/lib/money.js";
import { assertCanAccessBuilding, requireRole } from "@/lib/rbac.js";
import { getBuildingDetailTree } from "@/lib/services/buildingService.js";
import { updateBuildingSchema } from "@/lib/validators.js";
import { Building, Room, RoomBed, User } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    assertCanAccessBuilding(actor, id);

    const data = await getBuildingDetailTree(id, actor.role);
    return okResponse(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid building ID.", 400, "INVALID_ID");
    }

    const body = await request.json();
    const parsed = updateBuildingSchema.parse(body);

    await connectDB();
    const building = await Building.findById(id);
    if (!building) throw new AppError("Building not found.", 404, "NOT_FOUND");

    if (parsed.status && parsed.status !== "ACTIVE") {
      const busyBeds = await RoomBed.countDocuments({
        buildingId: building._id,
        status: { $in: ["OCCUPIED", "RESERVED"] },
      });
      if (busyBeds > 0) {
        throw new AppError(
          `Cannot mark building ${parsed.status} while ${busyBeds} bed(s) are occupied or reserved. Shift or checkout tenants first.`,
          409,
          "BUILDING_OCCUPIED"
        );
      }
    }

    if (parsed.code && parsed.code !== building.code) {
      const dup = await Building.findOne({ code: parsed.code, _id: { $ne: building._id } }).lean();
      if (dup) {
        throw new AppError(`Building code "${parsed.code}" is already in use.`, 409, "DUPLICATE_BUILDING_CODE");
      }
    }

    const oldName = building.name;
    if (parsed.name !== undefined) building.name = parsed.name;
    if (parsed.code !== undefined) building.code = parsed.code;
    if (parsed.address !== undefined) building.address = parsed.address;
    if (parsed.city !== undefined) building.city = parsed.city;
    if (parsed.landmark !== undefined) building.landmark = parsed.landmark;
    if (parsed.totalFloors !== undefined) building.totalFloors = parsed.totalFloors;
    if (parsed.genderPolicy !== undefined) building.genderPolicy = parsed.genderPolicy;
    if (parsed.status !== undefined) building.status = parsed.status;
    if (parsed.notes !== undefined) building.notes = parsed.notes;
    if (parsed.wifiSsid !== undefined) building.wifiSsid = parsed.wifiSsid;
    if (parsed.wifiPassword !== undefined) building.wifiPassword = parsed.wifiPassword;
    if (parsed.electricitySharingPolicy !== undefined) {
      building.electricitySharingPolicy = parsed.electricitySharingPolicy;
    }
    if (parsed.utilityBillingCycle !== undefined) {
      building.utilityBillingCycle = parsed.utilityBillingCycle;
    }
    if (parsed.electricityRateRupees !== undefined) {
      building.electricityRatePerUnitPaise =
        parsed.electricityRateRupees === null || parsed.electricityRateRupees === ""
          ? null
          : rupeesToPaise(parsed.electricityRateRupees);
    }
    if (parsed.electricityFreeUnitsPerRoom !== undefined) {
      building.electricityFreeUnitsPerRoom =
        parsed.electricityFreeUnitsPerRoom === null || parsed.electricityFreeUnitsPerRoom === ""
          ? null
          : Number(parsed.electricityFreeUnitsPerRoom);
    }
    if (Array.isArray(parsed.houseRules)) {
      building.houseRules = parsed.houseRules.filter(Boolean);
    }

    await building.save();

    if (oldName !== building.name) {
      await User.updateMany(
        { currentBuildingId: building._id },
        { $set: { buildingName: building.name } }
      );
    }

    await recordAuditLog({
      actor,
      action: "BUILDING_UPDATED",
      entityType: "Building",
      entityId: building._id,
      summary: `Updated building ${building.name} (${building.code})`,
      request,
    });

    return okResponse(
      { building: { ...building.toObject(), _id: String(building._id) } },
      "Building updated"
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid building ID.", 400, "INVALID_ID");
    }

    await connectDB();
    const building = await Building.findById(id);
    if (!building) throw new AppError("Building not found.", 404, "NOT_FOUND");

    const busyBeds = await RoomBed.countDocuments({
      buildingId: building._id,
      status: { $in: ["OCCUPIED", "RESERVED"] },
    });
    if (busyBeds > 0) {
      throw new AppError(
        `Cannot delete "${building.name}" because ${busyBeds} bed(s) are occupied or reserved. Shift or checkout tenants first.`,
        409,
        "BUILDING_OCCUPIED"
      );
    }

    await Promise.all([
      RoomBed.deleteMany({ buildingId: building._id }),
      Room.deleteMany({ buildingId: building._id }),
      User.updateMany(
        { assignedBuildingIds: building._id },
        { $pull: { assignedBuildingIds: building._id } }
      ),
      Building.deleteOne({ _id: building._id }),
    ]);

    await recordAuditLog({
      actor,
      action: "BUILDING_DELETED",
      entityType: "Building",
      entityId: building._id,
      summary: `Deleted empty building ${building.name} (${building.code})`,
      request,
    });

    return okResponse({ deletedId: String(building._id) }, `Building "${building.name}" deleted`);
  } catch (err) {
    return handleApiError(err);
  }
}
