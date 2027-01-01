import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { hashSecret } from "@/lib/auth.js";
import { requireRole, sanitizeUserForActor } from "@/lib/rbac.js";
import { indianPhoneSchema, pinSchema } from "@/lib/validators.js";
import { recordAuditLog } from "@/lib/audit.js";
import { Building, Session, User } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const wardens = await User.find({ role: "WARDEN", isDeleted: { $ne: true } })
      .sort({ createdAt: -1 })
      .lean();
    return okResponse({ wardens: wardens.map((w) => sanitizeUserForActor(w, actor)) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();

    const phone = indianPhoneSchema.parse(body.phone);
    const pin = pinSchema.parse(body.pin);
    const name = String(body.name || "").trim();
    if (name.length < 2) {
      throw new AppError("Warden name is required.", 400, "VALIDATION_ERROR");
    }

    const exists = await User.findOne({ phone }).lean();
    if (exists) {
      if (exists.isDeleted) {
        throw new AppError(
          "This mobile number belongs to an account in Deleted Accounts. Recover or permanently delete it first.",
          409,
          "DUPLICATE_PHONE_DELETED"
        );
      }
      throw new AppError("Mobile number is already registered.", 409, "DUPLICATE_PHONE");
    }

    const rawBuildings = Array.isArray(body.assignedBuildingIds)
      ? body.assignedBuildingIds.map(String).filter(Boolean)
      : [];
    if (rawBuildings.some((id) => !mongoose.isValidObjectId(id))) {
      throw new AppError("Invalid building ID in assignedBuildingIds.", 400, "VALIDATION_ERROR");
    }
    const validBuildings = rawBuildings.length
      ? await Building.find({ _id: { $in: rawBuildings } }).select("_id").lean()
      : [];
    if (validBuildings.length !== new Set(rawBuildings).size) {
      throw new AppError("One or more assigned buildings were not found.", 404, "NOT_FOUND");
    }

    const warden = await User.create({
      name: name.slice(0, 120),
      phone,
      email: String(body.email || "").trim().toLowerCase().slice(0, 160),
      pinHash: hashSecret(pin),
      role: "WARDEN",
      status: "ACTIVE",
      assignedBuildingIds: validBuildings.map((b) => b._id),
    });

    await recordAuditLog({
      actor,
      action: "WARDEN_ACCOUNT_CREATED",
      entityType: "User",
      entityId: warden._id,
      summary: `Created Warden account for ${warden.name} (${warden.phone})`,
      request,
    });

    return okResponse(
      { warden: sanitizeUserForActor(warden.toObject(), actor) },
      "Warden login account created",
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();
    const { wardenId, status, assignedBuildingIds } = body || {};

    if (!wardenId || !mongoose.isValidObjectId(wardenId) || (!["ACTIVE", "INACTIVE"].includes(status) && !Array.isArray(assignedBuildingIds))) {
      throw new AppError(
        "Valid wardenId and status (ACTIVE/INACTIVE) or assignedBuildingIds required.",
        400,
        "VALIDATION_ERROR"
      );
    }

    const warden = await User.findOne({ _id: wardenId, role: "WARDEN" });
    if (!warden) throw new AppError("Warden account not found.", 404, "NOT_FOUND");
    if (warden.isDeleted) {
      throw new AppError(
        "This Warden account is scheduled for deletion. Recover it before changing status.",
        409,
        "ACCOUNT_DELETED"
      );
    }

    if (["ACTIVE", "INACTIVE"].includes(status)) {
      warden.status = status;
      if (status !== "ACTIVE") {
        warden.tokenVersion = Number(warden.tokenVersion || 1) + 1;
        await Session.updateMany(
          { userId: warden._id, revokedAt: null },
          { $set: { revokedAt: new Date() } }
        );
      }
    }
    if (Array.isArray(assignedBuildingIds)) {
      const ids = assignedBuildingIds.map(String).filter(Boolean);
      if (ids.some((id) => !mongoose.isValidObjectId(id))) {
        throw new AppError("Invalid building ID in assignedBuildingIds.", 400, "VALIDATION_ERROR");
      }
      const found = ids.length ? await Building.find({ _id: { $in: ids } }).select("_id").lean() : [];
      if (found.length !== new Set(ids).size) {
        throw new AppError("One or more assigned buildings were not found.", 404, "NOT_FOUND");
      }
      warden.assignedBuildingIds = found.map((b) => b._id);
    }
    await warden.save();

    await recordAuditLog({
      actor,
      action: status ? "WARDEN_STATUS_CHANGED" : "WARDEN_BUILDINGS_UPDATED",
      entityType: "User",
      entityId: warden._id,
      summary: status
        ? `Set Warden ${warden.name} status to ${status}`
        : `Updated building assignments for Warden ${warden.name}`,
      metadata: {
        status: warden.status,
        assignedBuildingIds: warden.assignedBuildingIds.map(String),
      },
      request,
    });

    return okResponse(
      { warden: sanitizeUserForActor(warden.toObject(), actor) },
      status ? `Warden marked ${status}` : "Warden building access updated"
    );
  } catch (err) {
    return handleApiError(err);
  }
}
