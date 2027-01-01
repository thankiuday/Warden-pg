import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { hashSecret } from "@/lib/auth.js";
import { assertCanAccessBuilding, requireRole } from "@/lib/rbac.js";
import { pinResetByStaffSchema } from "@/lib/validators.js";
import { recordAuditLog } from "@/lib/audit.js";
import { Session, User } from "@/models/index.js";

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const body = await request.json();
    const { targetUserId, newPin } = body || {};

    if (!targetUserId || !mongoose.isValidObjectId(targetUserId)) {
      throw new AppError("Valid target user ID is required.", 400, "VALIDATION_ERROR");
    }
    const { newPin: validPin } = pinResetByStaffSchema.parse({ newPin });

    const target = await User.findById(targetUserId);
    if (!target || target.isDeleted) {
      throw new AppError("Target user not found.", 404, "NOT_FOUND");
    }

    if (actor.role === "WARDEN") {
      if (target.role !== "TENANT") {
        throw new AppError("Wardens can only reset PINs for Tenants.", 403, "FORBIDDEN");
      }
      assertCanAccessBuilding(actor, target.currentBuildingId);
    }

    target.pinHash = hashSecret(validPin);
    target.failedLoginAttempts = 0;
    target.lockUntil = null;
    target.tokenVersion = Number(target.tokenVersion || 1) + 1;
    await target.save();

    await Session.updateMany(
      { userId: target._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );

    await recordAuditLog({
      actor,
      action: "IN_PERSON_PIN_RESET",
      entityType: "User",
      entityId: target._id,
      summary: `${actor.role} ${actor.name} reset 4-digit PIN for ${target.name} (${target.role})`,
      request,
    });

    return okResponse(null, `PIN reset for ${target.name}. Active sessions revoked.`);
  } catch (err) {
    return handleApiError(err);
  }
}
