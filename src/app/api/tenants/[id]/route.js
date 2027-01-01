import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { encryptSensitive, maskKycNumber } from "@/lib/auth.js";
import {
  assertCanAccessBuilding,
  assertTenantSelfOrStaff,
  requireAuth,
  sanitizeUserForActor,
} from "@/lib/rbac.js";
import { recordAuditLog } from "@/lib/audit.js";
import { cleanupUploadedFile, safeDeleteLocalFile, saveUploadedFile } from "@/lib/upload.js";
import { deleteRemoteResource } from "@/lib/cloudinary.js";
import { getMonthKey } from "@/lib/ist.js";
import { rupeesToPaise } from "@/lib/money.js";
import { RoomBed, TenantStay, User } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request, context) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid tenant ID.", 400, "INVALID_ID");
    }
    assertTenantSelfOrStaff(actor, id);

    const target = await User.findById(id).lean();
    if (!target) throw new AppError("Tenant not found.", 404, "NOT_FOUND");
    if (actor.role === "WARDEN") {
      if (target.role !== "TENANT") {
        throw new AppError("Wardens can only view Tenant profiles.", 403, "FORBIDDEN");
      }
      assertCanAccessBuilding(actor, target.currentBuildingId);
    }

    const [stays, currentBed] = await Promise.all([
      TenantStay.find({ tenantId: id }).sort({ checkInDate: -1 }).lean(),
      target.currentBedId
        ? RoomBed.findById(target.currentBedId).select("roomType sharingType").lean()
        : Promise.resolve(null),
    ]);

    const tenant = sanitizeUserForActor(target, actor);
    if (currentBed) {
      tenant.roomType = currentBed.roomType || "NON_AC";
      tenant.sharingType = currentBed.sharingType || "";
    }

    return okResponse({
      tenant,
      stays,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireAuth(request);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid user ID.", 400, "INVALID_ID");
    }
    assertTenantSelfOrStaff(actor, id);

    const target = await User.findById(id).select("+kycLocalPath");
    if (!target) throw new AppError("User not found.", 404, "NOT_FOUND");
    if (actor.role === "WARDEN") {
      if (target.role !== "TENANT") {
        throw new AppError("Wardens can only edit Tenant profiles.", 403, "FORBIDDEN");
      }
      assertCanAccessBuilding(actor, target.currentBuildingId);
    }
    if (target.isDeleted) {
      throw new AppError(
        "This account is scheduled for deletion. Recover it before editing.",
        409,
        "ACCOUNT_DELETED"
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let body = {};
    let kycFile = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      body = Object.fromEntries(fd.entries());
      const f = fd.get("kycDocument");
      if (f && typeof f === "object" && f.size > 0) kycFile = f;
    } else {
      body = await request.json();
    }

    // Permitted self-service fields for Tenant
    if (body.email !== undefined) target.email = String(body.email).trim().toLowerCase();
    if (body.occupation !== undefined) target.occupation = String(body.occupation).trim();
    if (body.guardianName !== undefined) target.guardianName = String(body.guardianName).trim();
    if (body.guardianPhone !== undefined) target.guardianPhone = String(body.guardianPhone).trim();
    if (body.permanentAddress !== undefined) {
      target.permanentAddress = String(body.permanentAddress).trim();
    }

    const canEditKyc = actor.role === "OWNER" || (actor.role === "TENANT" && String(actor._id) === String(target._id));
    let oldKycPath = "";
    let oldKycCloudId = "";
    let oldKycIsPdf = false;
    let savedKycMeta = null;

    if (body.kycIdNumber !== undefined && String(body.kycIdNumber).trim()) {
      if (!canEditKyc) {
        throw new AppError("Wardens cannot modify Tenant KYC records.", 403, "FORBIDDEN");
      }
      const kycVal = String(body.kycIdNumber).trim();
      if (kycVal.length < 4 || kycVal.length > 30) {
        throw new AppError("KYC ID number must be between 4 and 30 characters.", 400, "VALIDATION_ERROR");
      }
      target.kycIdEncrypted = encryptSensitive(kycVal);
      target.kycIdMasked = maskKycNumber(kycVal);
      if (actor.role === "TENANT" || target.policeVerificationStatus === "PENDING") {
        target.policeVerificationStatus = "SUBMITTED";
      }
    }

    if (kycFile) {
      if (!canEditKyc) {
        throw new AppError("Wardens cannot upload Tenant KYC documents.", 403, "FORBIDDEN");
      }
      const saved = await saveUploadedFile({
        file: kycFile,
        category: "kyc",
        monthKey: getMonthKey(),
        allowPdf: true,
        preserveOriginal: true,
      });
      oldKycPath = target.kycLocalPath || "";
      oldKycCloudId = target.kycCloudinaryPublicId || "";
      oldKycIsPdf = String(target.kycCloudinaryUrl || "").toLowerCase().endsWith(".pdf");
      savedKycMeta = saved;
      target.kycLocalPath = saved.relativePath || "";
      target.kycCloudinaryUrl = saved.cloudinaryUrl || "";
      target.kycCloudinaryPublicId = saved.cloudinaryPublicId || "";
      target.kycDocUrl = `/api/files/kyc/${target._id}`;
      if (actor.role === "TENANT" || target.policeVerificationStatus === "PENDING") {
        target.policeVerificationStatus = "SUBMITTED";
      }
    }

    // Owner/Warden-only administrative fields
    if (actor.role === "OWNER" || actor.role === "WARDEN") {
      if (body.name) target.name = String(body.name).trim();
      if (body.policeVerificationStatus) {
        target.policeVerificationStatus = body.policeVerificationStatus;
      }
    }

    if (actor.role === "OWNER") {
      if (body.monthlyRentRupees !== undefined) {
        target.monthlyRent = rupeesToPaise(body.monthlyRentRupees);
      }
      if (body.depositTerms !== undefined) {
        target.depositTerms = String(body.depositTerms || "").trim().slice(0, 300);
      }
      if (body.securityDepositRupees !== undefined) {
        const requested = rupeesToPaise(body.securityDepositRupees);
        if (requested !== Number(target.securityDeposit || 0)) {
          const { LedgerEntry } = await import("@/models/index.js");
          const hasReceipt = await LedgerEntry.exists({
            tenantId: target._id,
            accountBucket: "SECURITY_DEPOSIT",
            type: "DEPOSIT_RECEIPT",
          });
          if (hasReceipt) {
            throw new AppError(
              "Cannot edit security deposit directly once a deposit receipt is recorded in the ledger. Use the Deposits hub to record collections or checkout settlements.",
              409,
              "DEPOSIT_LEDGER_LOCKED"
            );
          }
          target.securityDeposit = requested;
          target.depositStatus = requested > 0 ? "PENDING_COLLECTION" : "NOT_APPLICABLE";
        }
      }
      if (body.billingCycleType) {
        target.billingCycleType = body.billingCycleType;
      }
    }

    try {
      await target.save();
    } catch (saveErr) {
      if (savedKycMeta) await cleanupUploadedFile(savedKycMeta);
      throw saveErr;
    }

    if (oldKycPath && oldKycPath !== (savedKycMeta?.relativePath || "")) {
      await safeDeleteLocalFile(oldKycPath);
    }
    if (oldKycCloudId && oldKycCloudId !== (savedKycMeta?.cloudinaryPublicId || "")) {
      await deleteRemoteResource(oldKycCloudId, oldKycIsPdf ? "raw" : "image").catch(() => {});
    }

    await recordAuditLog({
      actor,
      action: "TENANT_PROFILE_UPDATED",
      entityType: "User",
      entityId: target._id,
      summary: `Updated profile/KYC for ${target.name}`,
      request,
    });

    return okResponse({ tenant: sanitizeUserForActor(target.toObject(), actor) }, "Profile updated");
  } catch (err) {
    return handleApiError(err);
  }
}
