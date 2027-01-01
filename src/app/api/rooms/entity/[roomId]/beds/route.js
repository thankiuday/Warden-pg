import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { connectDB } from "@/lib/db.js";
import { rupeesToPaise } from "@/lib/money.js";
import { requireRole } from "@/lib/rbac.js";
import { generateBedLabels } from "@/lib/services/buildingService.js";
import { Room, RoomBed } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { roomId } = await context.params;
    if (!mongoose.isValidObjectId(roomId)) {
      throw new AppError("Invalid room ID.", 400, "INVALID_ID");
    }

    const body = await request.json().catch(() => ({}));
    await connectDB();

    const room = await Room.findById(roomId);
    if (!room) throw new AppError("Room not found.", 404, "NOT_FOUND");

    const existingBeds = await RoomBed.find({ roomId: room._id }).select("bedNumber").lean();
    const existingSet = new Set(existingBeds.map((b) => b.bedNumber.toUpperCase()));

    let bedNumber = String(body.bedNumber || "").trim().toUpperCase();
    if (!bedNumber) {
      const candidates = generateBedLabels(existingBeds.length + 5);
      bedNumber = candidates.find((c) => !existingSet.has(c.toUpperCase())) || `B${existingBeds.length + 1}`;
    }

    if (existingSet.has(bedNumber)) {
      throw new AppError(`Bed ${bedNumber} already exists in Room ${room.roomNumber}.`, 409, "DUPLICATE_BED");
    }

    const hasRentOverride =
      body.baseRentRupees !== undefined && body.baseRentRupees !== "" && body.baseRentRupees !== null;
    const baseRent = hasRentOverride ? rupeesToPaise(body.baseRentRupees) : room.baseRent;

    const bed = await RoomBed.create({
      buildingId: room.buildingId,
      roomId: room._id,
      floor: room.floor,
      roomNumber: room.roomNumber,
      bedNumber,
      sharingType: room.sharingType,
      roomType: room.roomType,
      baseRent,
      hasRentOverride,
      status: "VACANT",
    });

    await recordAuditLog({
      actor,
      action: "BED_ADDED_TO_ROOM",
      entityType: "RoomBed",
      entityId: bed._id,
      summary: `Added Bed ${bed.bedNumber} to Room ${room.roomNumber}`,
      request,
    });

    return okResponse({ bed }, `Bed ${bed.bedNumber} added to Room ${room.roomNumber}`, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { roomId } = await context.params;
    const { searchParams } = new URL(request.url);
    const bedId = searchParams.get("bedId");

    if (!mongoose.isValidObjectId(roomId) || !mongoose.isValidObjectId(bedId)) {
      throw new AppError("Invalid room or bed ID.", 400, "INVALID_ID");
    }

    await connectDB();
    const bed = await RoomBed.findOne({ _id: bedId, roomId });
    if (!bed) throw new AppError("Bed not found in this room.", 404, "NOT_FOUND");

    if (bed.status === "OCCUPIED" || bed.status === "RESERVED" || bed.currentTenantId) {
      throw new AppError(
        `Cannot remove Bed ${bed.bedNumber} while it is ${bed.status}. Shift or checkout the tenant first.`,
        409,
        "BED_OCCUPIED"
      );
    }

    await RoomBed.deleteOne({ _id: bed._id });

    await recordAuditLog({
      actor,
      action: "BED_REMOVED_FROM_ROOM",
      entityType: "RoomBed",
      entityId: bed._id,
      summary: `Removed vacant Bed ${bed.bedNumber} from Room ${bed.roomNumber}`,
      request,
    });

    return okResponse({ deletedId: String(bed._id) }, `Bed ${bed.bedNumber} removed`);
  } catch (err) {
    return handleApiError(err);
  }
}
