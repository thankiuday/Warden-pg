import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { connectDB } from "@/lib/db.js";
import { assertCanAccessBuilding, requireRole } from "@/lib/rbac.js";
import { updateRoomEntity } from "@/lib/services/buildingService.js";
import { updateRoomEntitySchema } from "@/lib/validators.js";
import { Room, RoomBed } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { roomId } = await context.params;
    if (!mongoose.isValidObjectId(roomId)) {
      throw new AppError("Invalid room ID.", 400, "INVALID_ID");
    }

    await connectDB();
    const existing = await Room.findById(roomId).select("buildingId").lean();
    if (!existing) throw new AppError("Room not found.", 404, "NOT_FOUND");
    assertCanAccessBuilding(actor, existing.buildingId);

    const body = await request.json();
    const parsed = updateRoomEntitySchema.parse(body);
    const room = await updateRoomEntity({ actor, roomId, data: parsed, request });
    return okResponse({ room }, `Room ${room.roomNumber} updated`);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { roomId } = await context.params;
    if (!mongoose.isValidObjectId(roomId)) {
      throw new AppError("Invalid room ID.", 400, "INVALID_ID");
    }

    await connectDB();
    const room = await Room.findById(roomId);
    if (!room) throw new AppError("Room not found.", 404, "NOT_FOUND");

    const busyBeds = await RoomBed.countDocuments({
      roomId: room._id,
      status: { $in: ["OCCUPIED", "RESERVED"] },
    });
    if (busyBeds > 0) {
      throw new AppError(
        `Cannot delete Room ${room.roomNumber} while ${busyBeds} bed(s) are occupied or reserved.`,
        409,
        "ROOM_OCCUPIED"
      );
    }

    await Promise.all([
      RoomBed.deleteMany({ roomId: room._id }),
      Room.deleteOne({ _id: room._id }),
    ]);

    await recordAuditLog({
      actor,
      action: "ROOM_DELETED",
      entityType: "Room",
      entityId: room._id,
      summary: `Deleted empty Room ${room.roomNumber}`,
      request,
    });

    return okResponse({ deletedId: String(room._id) }, `Room ${room.roomNumber} deleted`);
  } catch (err) {
    return handleApiError(err);
  }
}
