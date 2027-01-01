import fs from "fs/promises";
import mongoose from "mongoose";
import { AppError } from "../apiResponse.js";
import { recordAuditLog } from "../audit.js";
import { connectDB } from "../db.js";
import { sanitizeUserForActor } from "../rbac.js";
import { resolveSafeUploadPath } from "../upload.js";
import { deleteRemoteResource } from "../cloudinary.js";
import {
  LedgerEntry,
  Notification,
  NotificationOutbox,
  RoomBed,
  Session,
  Subscription,
  User,
} from "../../models/index.js";

export const ACCOUNT_DELETE_GRACE_HOURS = 48;
export const ACCOUNT_DELETE_GRACE_MS = ACCOUNT_DELETE_GRACE_HOURS * 60 * 60 * 1000;

const DELETABLE_ROLES = new Set(["TENANT", "WARDEN"]);

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function assertValidObjectId(id) {
  if (!id || !mongoose.isValidObjectId(id)) {
    throw new AppError("Invalid account identifier.", 400, "INVALID_ID");
  }
}

/**
 * Soft-delete a TENANT or WARDEN account (Owner-only).
 * - Immediately blocks login, increments tokenVersion, and revokes all active sessions.
 * - Releases any occupied RoomBed to VACANT (saving previousBedId for possible recovery).
 * - Schedules permanent deletion 48 hours from now.
 */
export async function softDeleteAccount({
  actor,
  targetUserId,
  reason = "",
  request = null,
}) {
  if (!actor || actor.role !== "OWNER") {
    throw new AppError("Only the PG Owner can delete accounts.", 403, "FORBIDDEN");
  }
  assertValidObjectId(targetUserId);

  if (String(actor._id) === String(targetUserId)) {
    throw new AppError("You cannot delete your own Owner account.", 400, "CANNOT_DELETE_SELF");
  }

  await connectDB();

  const target = await User.findById(targetUserId);
  if (!target) {
    throw new AppError("Account not found.", 404, "NOT_FOUND");
  }

  if (target.role === "OWNER" || !DELETABLE_ROLES.has(target.role)) {
    throw new AppError(
      "Only Tenant and Warden accounts can be deleted.",
      403,
      "CANNOT_DELETE_OWNER"
    );
  }

  if (target.isDeleted) {
    throw new AppError(
      "This account is already scheduled for deletion.",
      409,
      "ACCOUNT_ALREADY_DELETED"
    );
  }

  let outstandingPaise = 0;
  if (target.role === "TENANT") {
    const openSubs = await Subscription.find({
      tenantId: target._id,
      status: { $ne: "CLOSED" },
    })
      .select("totalAmount paidAmount")
      .lean();
    for (const sub of openSubs) {
      outstandingPaise += Math.max(
        0,
        Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0)
      );
    }
  }

  const now = new Date();
  const scheduledPurgeAt = new Date(now.getTime() + ACCOUNT_DELETE_GRACE_MS);
  const cleanReason = String(reason || "").trim().slice(0, 300);

  let releasedBed = null;
  if (target.role === "TENANT") {
    const occupiedBed = await RoomBed.findOneAndUpdate(
      { currentTenantId: target._id },
      { $set: { status: "VACANT", currentTenantId: null } },
      { new: false }
    ).lean();
    if (occupiedBed) {
      releasedBed = {
        _id: String(occupiedBed._id),
        roomNumber: occupiedBed.roomNumber,
        bedNumber: occupiedBed.bedNumber,
      };
      target.previousBedId = occupiedBed._id;
    } else if (target.currentBedId) {
      target.previousBedId = target.currentBedId;
    }
    target.currentBedId = null;
  }

  target.previousStatus = target.status && target.status !== "DELETED" ? target.status : "ACTIVE";
  target.status = "DELETED";
  target.isDeleted = true;
  target.deletedAt = now;
  target.scheduledPurgeAt = scheduledPurgeAt;
  target.deletedBy = actor._id;
  target.deleteReason = cleanReason;
  target.tokenVersion = Number(target.tokenVersion || 1) + 1;
  await target.save();

  await Session.updateMany(
    { userId: target._id, revokedAt: null },
    { $set: { revokedAt: now } }
  );

  await recordAuditLog({
    actor,
    action: "ACCOUNT_SOFT_DELETED",
    entityType: "User",
    entityId: target._id,
    summary: `Soft-deleted ${target.role} account ${target.name} (${target.phone}); scheduled for permanent deletion in ${ACCOUNT_DELETE_GRACE_HOURS}h${releasedBed ? `; released Room ${releasedBed.roomNumber} Bed ${releasedBed.bedNumber}` : ""}`,
    metadata: {
      targetRole: target.role,
      previousStatus: target.previousStatus,
      scheduledPurgeAt: scheduledPurgeAt.toISOString(),
      reason: cleanReason,
      releasedBed,
      outstandingPaise,
    },
    request,
  });

  return {
    user: sanitizeUserForActor(target.toObject(), actor),
    releasedBed,
    outstandingPaise,
    scheduledPurgeAt,
  };
}

/**
 * Restore a soft-deleted TENANT or WARDEN account within the 48-hour recovery window.
 * If the tenant's previous bed is still VACANT, it is re-attached safely; otherwise
 * a bedConflict flag is returned so the Owner can assign a new bed.
 */
export async function restoreDeletedAccount({ actor, targetUserId, request = null }) {
  if (!actor || actor.role !== "OWNER") {
    throw new AppError("Only the PG Owner can recover accounts.", 403, "FORBIDDEN");
  }
  assertValidObjectId(targetUserId);

  await connectDB();

  const target = await User.findById(targetUserId);
  if (!target) {
    throw new AppError("Account not found.", 404, "NOT_FOUND");
  }

  if (!target.isDeleted) {
    throw new AppError("This account is not in the deleted queue.", 409, "ACCOUNT_NOT_DELETED");
  }

  const now = new Date();
  if (target.scheduledPurgeAt && new Date(target.scheduledPurgeAt) <= now) {
    throw new AppError(
      "The 48-hour recovery window has expired for this account.",
      410,
      "RECOVERY_EXPIRED"
    );
  }

  let nextStatus =
    target.previousStatus && target.previousStatus !== "DELETED"
      ? target.previousStatus
      : target.role === "WARDEN"
        ? "ACTIVE"
        : "CHECKED_OUT";
  let bedReattached = false;
  let bedConflict = false;
  let restoredBed = null;

  if (target.role === "TENANT" && target.previousStatus === "ACTIVE" && target.previousBedId) {
    const bed = await RoomBed.findOneAndUpdate(
      {
        _id: target.previousBedId,
        status: "VACANT",
        currentTenantId: null,
      },
      {
        $set: {
          status: "OCCUPIED",
          currentTenantId: target._id,
        },
      },
      { new: true }
    ).lean();

    if (bed) {
      target.currentBedId = bed._id;
      target.roomNumber = bed.roomNumber;
      target.bedNumber = bed.bedNumber;
      nextStatus = "ACTIVE";
      bedReattached = true;
      restoredBed = {
        _id: String(bed._id),
        roomNumber: bed.roomNumber,
        bedNumber: bed.bedNumber,
      };
    } else {
      bedConflict = true;
      nextStatus = "CHECKED_OUT";
      target.currentBedId = null;
    }
  }

  const previousReason = target.deleteReason || "";
  target.status = nextStatus;
  target.isDeleted = false;
  target.deletedAt = null;
  target.scheduledPurgeAt = null;
  target.deletedBy = null;
  target.deleteReason = "";
  target.previousStatus = "";
  target.previousBedId = null;
  await target.save();

  await recordAuditLog({
    actor,
    action: "ACCOUNT_RESTORED",
    entityType: "User",
    entityId: target._id,
    summary: `Recovered ${target.role} account ${target.name} (${target.phone}) as ${nextStatus}${bedReattached && restoredBed ? `; re-attached Room ${restoredBed.roomNumber} Bed ${restoredBed.bedNumber}` : ""}${bedConflict ? "; previous bed unavailable" : ""}`,
    metadata: {
      targetRole: target.role,
      restoredStatus: nextStatus,
      bedReattached,
      bedConflict,
      restoredBed,
      previousDeleteReason: previousReason,
    },
    request,
  });

  return {
    user: sanitizeUserForActor(target.toObject(), actor),
    bedReattached,
    bedConflict,
    restoredBed,
  };
}

/**
 * List soft-deleted TENANT / WARDEN accounts for the Owner recovery console.
 */
export async function listDeletedAccounts({ role = "ALL", search = "" } = {}) {
  await connectDB();

  const filter = {
    isDeleted: true,
    role:
      role === "TENANT" || role === "WARDEN"
        ? role
        : { $in: ["TENANT", "WARDEN"] },
  };

  const trimmed = String(search || "").trim();
  if (trimmed) {
    const rx = new RegExp(escapeRegex(trimmed), "i");
    filter.$or = [{ name: rx }, { phone: rx }, { roomNumber: rx }];
  }

  const deletedUsers = await User.find(filter)
    .populate("deletedBy", "name")
    .sort({ scheduledPurgeAt: 1, deletedAt: 1 })
    .lean();

  const userIds = deletedUsers.map((u) => u._id);
  const tenantIds = deletedUsers.filter((u) => u.role === "TENANT").map((u) => u._id);

  const [openSubs, ledgerTenantIds, ledgerStaffIds] = await Promise.all([
    tenantIds.length
      ? Subscription.find({
          tenantId: { $in: tenantIds },
          status: { $ne: "CLOSED" },
        })
          .select("tenantId totalAmount paidAmount")
          .lean()
      : Promise.resolve([]),
    userIds.length
      ? LedgerEntry.distinct("tenantId", { tenantId: { $in: userIds } })
      : Promise.resolve([]),
    userIds.length
      ? LedgerEntry.distinct("staffId", { staffId: { $in: userIds } })
      : Promise.resolve([]),
  ]);

  const duesByTenant = new Map();
  for (const sub of openSubs) {
    const key = String(sub.tenantId);
    const out = Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0));
    duesByTenant.set(key, (duesByTenant.get(key) || 0) + out);
  }

  const financialIdSet = new Set([
    ...ledgerTenantIds.filter(Boolean).map(String),
    ...ledgerStaffIds.filter(Boolean).map(String),
  ]);

  const nowMs = Date.now();
  const accounts = deletedUsers.map((u) => {
    const purgeMs = u.scheduledPurgeAt ? new Date(u.scheduledPurgeAt).getTime() : 0;
    const remainingMs = Math.max(0, purgeMs - nowMs);
    return {
      _id: String(u._id),
      name: u.name,
      phone: u.phone,
      email: u.email || "",
      role: u.role,
      profilePhotoUrl: u.profilePhotoUrl || "",
      roomNumber: u.roomNumber || "",
      bedNumber: u.bedNumber || "",
      previousStatus: u.previousStatus || "",
      deletedAt: u.deletedAt || null,
      scheduledPurgeAt: u.scheduledPurgeAt || null,
      deletedByName: u.deletedBy?.name || "Owner",
      deleteReason: u.deleteReason || "",
      remainingMs,
      isExpired: purgeMs > 0 && purgeMs <= nowMs,
      outstandingPaise: duesByTenant.get(String(u._id)) || 0,
      hasFinancialHistory: financialIdSet.has(String(u._id)),
    };
  });

  return {
    accounts,
    graceHours: ACCOUNT_DELETE_GRACE_HOURS,
    summary: {
      total: accounts.length,
      tenants: accounts.filter((a) => a.role === "TENANT").length,
      wardens: accounts.filter((a) => a.role === "WARDEN").length,
      expiringSoon: accounts.filter((a) => a.remainingMs <= 12 * 60 * 60 * 1000).length,
    },
  };
}

/**
 * Permanently delete a soft-deleted TENANT or WARDEN account and ephemeral personal data.
 * Immutable financial ledger entries and audit logs are strictly preserved.
 */
export async function purgeAccountPermanently({
  targetUserId,
  actor = null,
  isAutoPurge = false,
  request = null,
}) {
  if (!isAutoPurge && (!actor || actor.role !== "OWNER")) {
    throw new AppError("Only the PG Owner can permanently delete accounts.", 403, "FORBIDDEN");
  }
  assertValidObjectId(targetUserId);

  await connectDB();

  const target = await User.findById(targetUserId).select("+kycLocalPath");
  if (!target) {
    return { skipped: true, reason: "NOT_FOUND" };
  }

  if (target.role === "OWNER" || !DELETABLE_ROLES.has(target.role)) {
    throw new AppError(
      "Only Tenant and Warden accounts can be permanently deleted.",
      403,
      "CANNOT_DELETE_OWNER"
    );
  }

  if (!target.isDeleted) {
    throw new AppError(
      "Account must be soft-deleted before permanent deletion.",
      409,
      "ACCOUNT_NOT_DELETED"
    );
  }

  // Delete private KYC document file from disk / Cloudinary if present
  if (target.kycLocalPath) {
    try {
      const fullPath = resolveSafeUploadPath(target.kycLocalPath);
      await fs.unlink(fullPath);
    } catch (err) {
      if (err?.code !== "ENOENT") {
        console.error("[ACCOUNT_PURGE] Failed to remove KYC file:", err?.message);
      }
    }
  }
  if (target.kycCloudinaryPublicId) {
    const isPdf = String(target.kycCloudinaryUrl || "").toLowerCase().endsWith(".pdf");
    await deleteRemoteResource(target.kycCloudinaryPublicId, isPdf ? "raw" : "image").catch(() => {});
  }

  // Check immutable financial history before removing the User doc
  const hadFinancialHistory = Boolean(
    await LedgerEntry.exists({
      $or: [
        { tenantId: target._id },
        { staffId: target._id },
        { createdBy: target._id },
        { verifiedBy: target._id },
      ],
    })
  );

  // Safety detach any bed still pointing at this user & clean ephemeral collections
  await Promise.all([
    RoomBed.updateMany(
      { currentTenantId: target._id },
      { $set: { currentTenantId: null, status: "VACANT" } }
    ),
    Session.deleteMany({ userId: target._id }),
    Notification.deleteMany({ userId: target._id }),
    NotificationOutbox.deleteMany({ recipientUserId: target._id }),
  ]);

  const deleteRes = await User.deleteOne({ _id: target._id, isDeleted: true });
  if (deleteRes.deletedCount === 0) {
    return { skipped: true, reason: "ALREADY_DELETED" };
  }

  await recordAuditLog({
    actor: isAutoPurge ? { role: "SYSTEM", name: "System Auto-Purge" } : actor,
    action: "ACCOUNT_PERMANENTLY_DELETED",
    entityType: "User",
    entityId: target._id,
    summary: `${isAutoPurge ? "Auto-purged" : "Permanently deleted"} ${target.role} account ${target.name} (${target.phone})${hadFinancialHistory ? " (immutable ledger preserved)" : ""}`,
    metadata: {
      targetRole: target.role,
      deleteReason: target.deleteReason || "",
      deletedAt: target.deletedAt ? new Date(target.deletedAt).toISOString() : null,
      hadFinancialHistory,
      isAutoPurge,
    },
    request,
  });

  return {
    skipped: false,
    deletedUserId: String(target._id),
    role: target.role,
    name: target.name,
    hadFinancialHistory,
  };
}

/**
 * Worker sweep: permanently delete all soft-deleted accounts whose 48-hour grace period elapsed.
 */
export async function purgeExpiredDeletedAccounts({ now = new Date() } = {}) {
  await connectDB();

  const expired = await User.find({
    isDeleted: true,
    role: { $in: ["TENANT", "WARDEN"] },
    scheduledPurgeAt: { $lte: now },
  })
    .select("_id")
    .lean();

  let purged = 0;
  let failed = 0;
  const errors = [];

  for (const row of expired) {
    try {
      const res = await purgeAccountPermanently({
        targetUserId: row._id,
        isAutoPurge: true,
      });
      if (!res.skipped) purged += 1;
    } catch (err) {
      failed += 1;
      errors.push({ userId: String(row._id), message: err?.message || "Purge failed" });
    }
  }

  return { found: expired.length, purged, failed, errors };
}
