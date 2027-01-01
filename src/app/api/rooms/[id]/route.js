import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, requireRole } from "@/lib/rbac.js";
import { rupeesToPaise } from "@/lib/money.js";
import { recordAuditLog } from "@/lib/audit.js";
import { RoomBed } from "@/models/index.js";

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid bed ID.", 400, "INVALID_ID");
    }
    const body = await request.json();

    const bed = await RoomBed.findById(id);
    if (!bed) throw new AppError("Bed not found.", 404, "NOT_FOUND");
    assertCanAccessBuilding(actor, bed.buildingId);

    if (body.status && ["VACANT", "MAINTENANCE"].includes(body.status)) {
      if (bed.status === "OCCUPIED" || bed.currentTenantId) {
        throw new AppError(
          "Cannot mark an occupied bed as vacant or maintenance. Shift or checkout tenant first.",
          409,
          "BED_OCCUPIED"
        );
      }
      if (bed.status === "RESERVED") {
        throw new AppError(
          "Cancel the reservation properly before marking this bed vacant or maintenance.",
          409,
          "BED_RESERVED"
        );
      }
      bed.status = body.status;
    }

    if (body.resetRentOverride === true && bed.roomId) {
      if (actor.role !== "OWNER") {
        throw new AppError("Only Owner can modify base room rent.", 403, "FORBIDDEN");
      }
      const { Room } = await import("@/models/index.js");
      const parentRoom = await Room.findById(bed.roomId).select("baseRent").lean();
      if (parentRoom) {
        bed.baseRent = parentRoom.baseRent;
        bed.hasRentOverride = false;
      }
    } else if (body.baseRentRupees !== undefined) {
      if (actor.role !== "OWNER") {
        throw new AppError("Only Owner can modify base room rent.", 403, "FORBIDDEN");
      }
      bed.baseRent = rupeesToPaise(body.baseRentRupees);
      bed.hasRentOverride = true;
    }

    if (body.sharingType) {
      if (actor.role !== "OWNER") {
        throw new AppError("Only Owner can modify room sharing type.", 403, "FORBIDDEN");
      }
      bed.sharingType = body.sharingType;
    }

    if (body.roomType && ["AC", "NON_AC"].includes(body.roomType)) {
      if (actor.role !== "OWNER") {
        throw new AppError("Only Owner can modify room AC type.", 403, "FORBIDDEN");
      }
      bed.roomType = body.roomType;
    }

    await bed.save();

    await recordAuditLog({
      actor,
      action: "BED_UPDATED",
      entityType: "RoomBed",
      entityId: bed._id,
      summary: `Updated Room ${bed.roomNumber} Bed ${bed.bedNumber} (${bed.status})`,
      request,
    });

    return okResponse({ bed }, "Bed updated");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;

    const bed = await RoomBed.findById(id);
    if (!bed) throw new AppError("Bed not found.", 404, "NOT_FOUND");

    if (bed.status === "OCCUPIED" || bed.status === "RESERVED" || bed.currentTenantId) {
      throw new AppError(
        `Cannot delete Bed ${bed.bedNumber} in Room ${bed.roomNumber} while it is ${bed.status}. Shift, checkout, or delete the tenant first.`,
        409,
        "BED_OCCUPIED"
      );
    }

    await RoomBed.deleteOne({ _id: bed._id });

    await recordAuditLog({
      actor,
      action: "BED_DELETED",
      entityType: "RoomBed",
      entityId: bed._id,
      summary: `Deleted vacant Bed ${bed.bedNumber} from Room ${bed.roomNumber}`,
      request,
    });

    return okResponse({ deletedId: String(bed._id) }, `Bed ${bed.bedNumber} deleted`);
  } catch (err) {
    return handleApiError(err);
  }
}
