import mongoose from "mongoose";
import { cookies } from "next/headers";
import { connectDB } from "./db.js";
import { AppError } from "./apiResponse.js";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./auth.js";
import { Session, User } from "../models/index.js";

/**
 * Verify CSRF Same-Origin for mutating requests coming from browser contexts.
 */
export function assertSameOrigin(request) {
  const method = (request.method || "GET").toUpperCase();
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return;

  const origin = request.headers.get("origin");
  if (!origin) return; // Non-browser/same-origin clients without Origin header

  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) return;

  try {
    const originHost = new URL(origin).host;
    if (originHost !== host) {
      throw new AppError("Cross-site request blocked.", 403, "CSRF_FORBIDDEN");
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("Invalid request origin.", 403, "CSRF_FORBIDDEN");
  }
}

/**
 * Authenticate the current request using HTTP-only JWT cookie + active MongoDB session
 * + user tokenVersion + active status check.
 */
export async function requireAuth(request, { checkCsrf = true } = {}) {
  if (checkCsrf && request) {
    assertSameOrigin(request);
  }

  let token = null;
  if (request?.cookies?.get) {
    token = request.cookies.get(SESSION_COOKIE_NAME)?.value || null;
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value || null;
  }

  if (!token) {
    throw new AppError("Authentication required. Please log in.", 401, "UNAUTHORIZED");
  }

  const payload = await verifySessionToken(token);
  if (!payload) {
    throw new AppError("Session expired or invalid. Please log in again.", 401, "SESSION_INVALID");
  }

  await connectDB();

  const [sessionDoc, user] = await Promise.all([
    Session.findOne({ jti: payload.jti, userId: payload.userId, revokedAt: null }).lean(),
    User.findById(payload.userId).lean(),
  ]);

  if (!sessionDoc || new Date(sessionDoc.expiresAt) <= new Date()) {
    throw new AppError("Your session has expired or been revoked.", 401, "SESSION_REVOKED");
  }

  if (!user || user.isDeleted || user.status !== "ACTIVE") {
    throw new AppError("Account is inactive or unavailable.", 403, "ACCOUNT_INACTIVE");
  }

  if (user.role !== payload.role) {
    throw new AppError("Session role mismatch. Please log in again.", 401, "SESSION_REVOKED");
  }

  if (Number(user.tokenVersion || 1) !== payload.tokenVersion) {
    throw new AppError("Session was invalidated. Please log in again.", 401, "SESSION_REVOKED");
  }

  return {
    user,
    session: sessionDoc,
  };
}

/**
 * Enforce server-side RBAC on every protected route.
 */
export async function requireRole(request, allowedRoles = []) {
  const ctx = await requireAuth(request);
  if (allowedRoles.length > 0 && !allowedRoles.includes(ctx.user.role)) {
    throw new AppError(
      "You do not have permission to perform this action.",
      403,
      "FORBIDDEN"
    );
  }
  return ctx;
}

/**
 * Prevent horizontal privilege escalation: a TENANT can only access their own records.
 */
export function assertTenantSelfOrStaff(actor, targetTenantId) {
  if (actor.role === "OWNER" || actor.role === "WARDEN") return;
  if (String(actor._id) !== String(targetTenantId)) {
    throw new AppError("Access denied to another tenant's data.", 403, "TENANT_ISOLATION");
  }
}

/**
 * Database-level confidentiality filter for helpdesk tickets.
 * DIRECT_OWNER / isPrivateToOwner tickets are strictly excluded for Warden.
 */
export function buildTicketScopeFilter(actor) {
  if (actor.role === "OWNER") return {};
  if (actor.role === "WARDEN") {
    return {
      isPrivateToOwner: false,
      category: { $ne: "DIRECT_OWNER" },
    };
  }
  return { tenantId: actor._id };
}

/**
 * Database-level filter for payment claims.
 * Warden can ONLY see and act on WARDEN QR claims.
 */
export function buildClaimScopeFilter(actor) {
  if (actor.role === "OWNER") return {};
  if (actor.role === "WARDEN") return { paidTo: "WARDEN" };
  return { tenantId: actor._id };
}

/**
 * Restrict access to private uploaded documents (KYC, payment proofs, bills, complaint photos).
 */
export function assertCanAccessFile(actor, recordType, record) {
  if (actor.role === "OWNER") return;

  if (recordType === "KYC") {
    // Only Owner and the Tenant themselves may access KYC docs; Warden is blocked.
    if (actor.role === "TENANT" && String(record._id) === String(actor._id)) return;
    throw new AppError("Restricted KYC document access denied.", 403, "RESTRICTED_DOCUMENT");
  }

  if (recordType === "PAYMENT_CLAIM") {
    if (actor.role === "WARDEN" && record.paidTo === "WARDEN") {
      assertCanAccessBuilding(actor, record.buildingId);
      return;
    }
    if (actor.role === "TENANT" && String(record.tenantId) === String(actor._id)) return;
    throw new AppError("You cannot access this payment proof.", 403, "FORBIDDEN");
  }

  if (recordType === "TICKET") {
    if (actor.role === "WARDEN" && !record.isPrivateToOwner && record.category !== "DIRECT_OWNER") {
      assertCanAccessBuilding(actor, record.buildingId);
      return;
    }
    if (actor.role === "TENANT" && String(record.tenantId) === String(actor._id)) return;
    throw new AppError("You cannot access this ticket attachment.", 403, "FORBIDDEN");
  }

  if (recordType === "EXPENSE") {
    if (actor.role === "WARDEN") {
      assertCanAccessBuilding(actor, record.buildingId);
      return;
    }
    throw new AppError("Tenants cannot access expense bills.", 403, "FORBIDDEN");
  }

  if (recordType === "UTILITY_BILL") {
    if (actor.role === "WARDEN") {
      assertCanAccessBuilding(actor, record.buildingId);
      return;
    }
    throw new AppError("Building utility bills are internal to Owner and Warden.", 403, "FORBIDDEN");
  }

  if (recordType === "AC_METER_PHOTO") {
    if (actor.role === "WARDEN") {
      assertCanAccessBuilding(actor, record.buildingId);
      return;
    }
    if (actor.role === "TENANT") {
      const inReading =
        Array.isArray(record.allocations) &&
        record.allocations.some((a) => String(a.tenantId) === String(actor._id));
      if (inReading) return;
    }
    throw new AppError("You cannot access this meter photo.", 403, "FORBIDDEN");
  }

  if (recordType === "AC_PAYMENT_PROOF") {
    if (actor.role === "TENANT" && String(record.payerTenantId) === String(actor._id)) {
      return;
    }
    throw new AppError("Only the Owner and payer can access this AC payment proof.", 403, "FORBIDDEN");
  }

  if (recordType === "CHECKLIST") {
    if (actor.role === "WARDEN") {
      assertCanAccessBuilding(actor, record.buildingId);
      return;
    }
    if (actor.role === "TENANT" && String(record.tenantId) === String(actor._id)) {
      return;
    }
    throw new AppError("You cannot access this checklist photo.", 403, "FORBIDDEN");
  }

  if (recordType === "PAYMENT_QR") {
    if (actor.role === "WARDEN" || actor.role === "TENANT") {
      if (record.isActive) return;
      throw new AppError("This payment QR is no longer active.", 403, "FORBIDDEN");
    }
    throw new AppError("Document access denied.", 403, "FORBIDDEN");
  }

  throw new AppError("Document access denied.", 403, "FORBIDDEN");
}

/**
 * Database-level filter for building-scoped resources (Warden scoping).
 * OWNER sees all buildings.
 * WARDEN with empty assignedBuildingIds sees all buildings (backward-compatible).
 * WARDEN with assignedBuildingIds is strictly restricted to those buildings.
 */
function toFilterId(value, asObjectId) {
  const s = String(value);
  if (!mongoose.isValidObjectId(s)) {
    throw new AppError("Invalid building ID.", 400, "INVALID_ID");
  }
  return asObjectId ? new mongoose.Types.ObjectId(s) : s;
}

export function buildBuildingScopeFilter(
  actor,
  field = "buildingId",
  requestedBuildingId = null,
  { asObjectId = false } = {}
) {
  if (!actor) {
    throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
  }
  const hasRequested =
    requestedBuildingId && requestedBuildingId !== "ALL" && String(requestedBuildingId).trim();

  if (actor.role === "OWNER") {
    return hasRequested ? { [field]: toFilterId(requestedBuildingId, asObjectId) } : {};
  }

  if (actor.role === "WARDEN") {
    const assigned = Array.isArray(actor.assignedBuildingIds)
      ? actor.assignedBuildingIds.map(String).filter(Boolean)
      : [];
    if (assigned.length === 0) {
      return hasRequested ? { [field]: toFilterId(requestedBuildingId, asObjectId) } : {};
    }
    if (hasRequested) {
      if (!assigned.includes(String(requestedBuildingId))) {
        throw new AppError("You do not have access to this building.", 403, "BUILDING_FORBIDDEN");
      }
      return { [field]: toFilterId(requestedBuildingId, asObjectId) };
    }
    return { [field]: { $in: assigned.map((id) => toFilterId(id, asObjectId)) } };
  }

  if (actor.role === "TENANT") {
    if (!actor.currentBuildingId) {
      return { [field]: null };
    }
    if (hasRequested && String(requestedBuildingId) !== String(actor.currentBuildingId)) {
      throw new AppError("You do not have access to this building.", 403, "BUILDING_FORBIDDEN");
    }
    return { [field]: toFilterId(actor.currentBuildingId, asObjectId) };
  }

  throw new AppError("You do not have permission to access buildings.", 403, "FORBIDDEN");
}

export function assertCanAccessBuilding(actor, buildingId) {
  if (!actor) {
    throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
  }
  if (actor.role === "OWNER") return;
  if (actor.role === "WARDEN") {
    const assigned = Array.isArray(actor.assignedBuildingIds)
      ? actor.assignedBuildingIds.map(String).filter(Boolean)
      : [];
    if (assigned.length === 0) return;
    if (!buildingId || !assigned.includes(String(buildingId))) {
      throw new AppError("You do not have access to this building.", 403, "BUILDING_FORBIDDEN");
    }
    return;
  }
  if (actor.role === "TENANT") {
    if (!actor.currentBuildingId || !buildingId || String(actor.currentBuildingId) !== String(buildingId)) {
      throw new AppError("You do not have access to this building.", 403, "BUILDING_FORBIDDEN");
    }
    return;
  }
  throw new AppError("You do not have access to this building.", 403, "BUILDING_FORBIDDEN");
}

/**
 * Strip sensitive internal fields before sending user objects to the frontend.
 */
export function sanitizeUserForActor(targetUser, actor) {
  if (!targetUser) return null;
  const isOwner = actor?.role === "OWNER";
  const isSelf = actor && String(actor._id) === String(targetUser._id);

  const base = {
    _id: String(targetUser._id),
    name: targetUser.name,
    phone: targetUser.phone,
    email: targetUser.email || "",
    role: targetUser.role,
    status: targetUser.status,
    profilePhotoUrl: targetUser.profilePhotoUrl || "",
    occupation: targetUser.occupation || "",
    roomNumber: targetUser.roomNumber || "",
    bedNumber: targetUser.bedNumber || "",
    currentBuildingId: targetUser.currentBuildingId ? String(targetUser.currentBuildingId) : null,
    buildingName: targetUser.buildingName || "",
    currentRoomId: targetUser.currentRoomId ? String(targetUser.currentRoomId) : null,
    currentBedId: targetUser.currentBedId ? String(targetUser.currentBedId) : null,
    assignedBuildingIds: Array.isArray(targetUser.assignedBuildingIds)
      ? targetUser.assignedBuildingIds.map(String)
      : [],
    joiningDate: targetUser.joiningDate || null,
    checkoutDate: targetUser.checkoutDate || null,
    monthlyRent: targetUser.monthlyRent || 0,
    securityDeposit: targetUser.securityDeposit || 0,
    depositStatus:
      targetUser.depositStatus ||
      (Number(targetUser.securityDeposit || 0) > 0 ? "HELD" : "NOT_APPLICABLE"),
    depositTerms: targetUser.depositTerms || "",
    depositCollectedAt: targetUser.depositCollectedAt || null,
    depositPaymentMode: targetUser.depositPaymentMode || "",
    depositPaymentRef: targetUser.depositPaymentRef || "",
    depositReceivedBy: targetUser.depositReceivedBy || "",
    billingCycleType: targetUser.billingCycleType || "FIXED_FIRST",
    policeVerificationStatus: targetUser.policeVerificationStatus || "PENDING",
    createdAt: targetUser.createdAt,
  };

  if (isOwner || isSelf) {
    base.guardianName = targetUser.guardianName || "";
    base.guardianPhone = targetUser.guardianPhone || "";
    base.permanentAddress = targetUser.permanentAddress || "";
    base.kycIdMasked = targetUser.kycIdMasked || "";
    base.kycDocUrl = targetUser.kycDocUrl || "";
  }

  if (isOwner) {
    base.isDeleted = Boolean(targetUser.isDeleted);
    base.deletedAt = targetUser.deletedAt || null;
    base.scheduledPurgeAt = targetUser.scheduledPurgeAt || null;
    base.deleteReason = targetUser.deleteReason || "";
    base.previousStatus = targetUser.previousStatus || "";
  }

  return base;
}
