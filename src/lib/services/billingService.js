import mongoose from "mongoose";
import { PaymentClaim, PaymentReceiver, Subscription, User } from "../../models/index.js";
import { AppError } from "../apiResponse.js";
import { evaluateSubscriptionStatus } from "../billing.js";
import { createLedgerEntry, generateTxRef } from "../ledger.js";
import { formatINR, rupeesToPaise } from "../money.js";
import { recordAuditLog } from "../audit.js";
import { enqueueEmailOutbox } from "../mailer.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter } from "../rbac.js";
import { cleanupUploadedFile, saveUploadedFile } from "../upload.js";
import { getOrCreatePgSettings } from "./settingsService.js";
import { notifyRoles, notifyUser } from "./notificationService.js";

/**
 * Submit a manual UPI payment claim by a Tenant.
 * IMPORTANT: Never modifies subscription financial status until verified!
 */
export async function submitPaymentClaim({ actor, data, file = null, request = null }) {
  const settings = await getOrCreatePgSettings();
  const amountPaise = rupeesToPaise(data.amountRupees);

  if (amountPaise < 100) {
    throw new AppError("Minimum payment claim amount is ₹1.", 400, "INVALID_AMOUNT");
  }

  const subscription = await Subscription.findOne({
    _id: data.subscriptionId,
    tenantId: actor._id,
  });

  if (!subscription) {
    throw new AppError("Billing cycle not found.", 404, "NOT_FOUND");
  }

  if (subscription.status === "CLOSED") {
    throw new AppError("This billing cycle is already fully paid.", 400, "ALREADY_PAID");
  }

  const outstanding = Math.max(
    0,
    Number(subscription.totalAmount || 0) - Number(subscription.paidAmount || 0)
  );

  if (amountPaise > outstanding) {
    throw new AppError(
      `Claim amount (${formatINR(amountPaise)}) exceeds the remaining due (${formatINR(outstanding)}).`,
      400,
      "OVERPAYMENT_NOT_ALLOWED"
    );
  }

  if (!settings.allowPartialPayments && amountPaise < outstanding) {
    throw new AppError(
      `Partial payments are disabled. Please pay the full due amount of ${formatINR(outstanding)}.`,
      400,
      "PARTIAL_PAYMENT_DISABLED"
    );
  }

  // Verify receiver is active
  let receiver = null;
  if (data.receiverId) {
    receiver = await PaymentReceiver.findOne({
      _id: data.receiverId,
      role: data.paidTo,
      isActive: true,
    }).lean();
  } else {
    receiver = await PaymentReceiver.findOne({ role: data.paidTo, isActive: true }).lean();
  }

  if (!receiver) {
    throw new AppError(
      `The selected ${data.paidTo} payment QR receiver is inactive or unavailable.`,
      400,
      "RECEIVER_INACTIVE"
    );
  }

  const normalizedUtr = String(data.utrNumber || "").trim().toUpperCase();
  if (normalizedUtr && !/^\d{12}$/.test(normalizedUtr)) {
    throw new AppError("UTR must be a valid 12-digit transaction reference.", 400, "INVALID_UTR");
  }

  if (!file && !normalizedUtr) {
    throw new AppError(
      "Please upload your payment screenshot or enter the 12-digit UTR number.",
      400,
      "PROOF_REQUIRED"
    );
  }

  if (normalizedUtr) {
    const existingUtr = await PaymentClaim.findOne({
      utrNumber: normalizedUtr,
      status: { $in: ["PENDING", "APPROVED"] },
    }).lean();

    if (existingUtr) {
      throw new AppError(
        "This 12-digit UTR number has already been submitted.",
        409,
        "DUPLICATE_UTR"
      );
    }
  }

  if (settings.requirePaymentScreenshot && !file) {
    throw new AppError(
      "Payment screenshot is required by PG policy.",
      400,
      "SCREENSHOT_REQUIRED"
    );
  }

  let savedFile = null;
  if (file) {
    savedFile = await saveUploadedFile({
      file,
      category: "payment",
      monthKey: subscription.billingMonth,
      allowPdf: false,
    });
  }

  try {
    const claim = await PaymentClaim.create({
      subscriptionId: subscription._id,
      tenantId: actor._id,
      tenantName: actor.name,
      buildingId: subscription.buildingId || actor.currentBuildingId || null,
      buildingName: subscription.buildingName || actor.buildingName || "",
      roomNumber: subscription.roomNumber,
      bedNumber: subscription.bedNumber,
      billingMonth: subscription.billingMonth,
      amountPaid: amountPaise,
      paidTo: data.paidTo,
      receiverId: receiver._id,
      utrNumber: normalizedUtr,
      localFilePath: savedFile?.relativePath || "",
      cloudinaryUrl: savedFile?.cloudinaryUrl || "",
      cloudinaryPublicId: savedFile?.cloudinaryPublicId || "",
      mimeType: savedFile?.mimeType || "",
      fileSize: savedFile?.fileSize || 0,
      status: "PENDING",
    });

    const targetRoles = data.paidTo === "WARDEN" ? ["OWNER", "WARDEN"] : ["OWNER"];
    await notifyRoles({
      roles: targetRoles,
      buildingId: claim.buildingId,
      title: "New Payment Proof Submitted",
      message: `${actor.name} (Room ${subscription.roomNumber}) submitted ${formatINR(amountPaise)} to ${data.paidTo} (${normalizedUtr ? `UTR: ${normalizedUtr}` : "Screenshot attached"}).`,
      category: "PAYMENT",
      relatedEntityType: "PaymentClaim",
      relatedEntityId: claim._id,
      actionUrl: data.paidTo === "WARDEN" ? "/warden/verify" : "/owner/billing?tab=claims",
    });

    await recordAuditLog({
      actor,
      action: "PAYMENT_CLAIM_SUBMITTED",
      entityType: "PaymentClaim",
      entityId: claim._id,
      summary: `Submitted ${formatINR(amountPaise)} claim (${data.paidTo}) UTR ${normalizedUtr}`,
      metadata: { subscriptionId: String(subscription._id), paidTo: data.paidTo },
      request,
    });

    return claim;
  } catch (err) {
    if (savedFile) {
      await cleanupUploadedFile(savedFile);
    }
    throw err;
  }
}

/**
 * Atomically approve or reject a PENDING payment claim.
 * Enforces RBAC: Warden can only verify claims with paidTo === "WARDEN".
 */
export async function verifyPaymentClaim({
  actor,
  claimId,
  decision, // "APPROVE" | "REJECT"
  rejectionReason = "",
  request = null,
}) {
  if (!["OWNER", "WARDEN"].includes(actor.role)) {
    throw new AppError("Only Owner or Warden can verify payment claims.", 403, "FORBIDDEN");
  }

  if (!mongoose.isValidObjectId(claimId)) {
    throw new AppError("Invalid payment claim ID.", 400, "INVALID_ID");
  }

  const safeReason = typeof rejectionReason === "string" ? rejectionReason.trim() : "";
  if (decision === "REJECT" && safeReason.length < 3) {
    throw new AppError(
      "A clear rejection reason (minimum 3 characters) is required.",
      400,
      "REASON_REQUIRED"
    );
  }

  const existing = await PaymentClaim.findById(claimId).lean();
  if (!existing) {
    throw new AppError("Payment claim not found.", 404, "NOT_FOUND");
  }
  if (actor.role === "WARDEN") {
    if (existing.paidTo !== "WARDEN") {
      throw new AppError(
        "Wardens cannot verify payments made to Owner QR.",
        403,
        "FORBIDDEN_OWNER_CLAIM"
      );
    }
    assertCanAccessBuilding(actor, existing.buildingId);
  }
  if (existing.status !== "PENDING") {
    throw new AppError(
      `This payment claim has already been ${existing.status.toLowerCase()}.`,
      409,
      "CLAIM_ALREADY_PROCESSED"
    );
  }

  const filter = {
    _id: claimId,
    status: "PENDING",
    ...(actor.role === "WARDEN"
      ? { paidTo: "WARDEN", ...buildBuildingScopeFilter(actor, "buildingId") }
      : {}),
  };

  const now = new Date();
  const receiptNumber = decision === "APPROVE" ? generateTxRef("RCP") : "";

  const claim = await PaymentClaim.findOneAndUpdate(
    filter,
    {
      $set: {
        status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
        verifiedBy: actor._id,
        verifiedAt: now,
        rejectionReason: decision === "REJECT" ? safeReason : "",
        receiptNumber,
      },
    },
    { new: true }
  );

  if (!claim) {
    throw new AppError(
      "Claim was already verified concurrently by another staff member.",
      409,
      "CONCURRENT_VERIFICATION"
    );
  }

  const settings = await getOrCreatePgSettings();
  const tenant = await User.findById(claim.tenantId).lean();

  if (decision === "APPROVE") {
    const subscription = await Subscription.findOneAndUpdate(
      { _id: claim.subscriptionId },
      { $inc: { paidAmount: Number(claim.amountPaid) } },
      { new: true }
    );
    if (!subscription) {
      throw new AppError("Linked subscription not found.", 404, "NOT_FOUND");
    }

    const accountBucket = claim.paidTo === "WARDEN" ? "WARDEN_CASH" : "OWNER_UPI";
    // Always attribute WARDEN_CASH entries to the actual Warden, even when Owner approves the proof.
    let attributedStaffId = null;
    if (claim.paidTo === "WARDEN") {
      if (actor.role === "WARDEN") {
        attributedStaffId = actor._id;
      } else {
        const bId = claim.buildingId || subscription.buildingId || null;
        const wardenQuery = { role: "WARDEN", status: "ACTIVE", isDeleted: { $ne: true } };
        const matchedWarden =
          (bId
            ? await User.findOne({ ...wardenQuery, assignedBuildingIds: bId }).select("_id").lean()
            : null) ||
          (await User.findOne(wardenQuery).select("_id").lean());
        attributedStaffId = matchedWarden?._id || actor._id;
      }
    }

    await createLedgerEntry({
      type: "RENT_COLLECTION",
      amount: claim.amountPaid,
      direction: "CREDIT",
      accountBucket,
      tenantId: claim.tenantId,
      buildingId: claim.buildingId || subscription.buildingId || null,
      staffId: attributedStaffId,
      claimId: claim._id,
      subscriptionId: subscription._id,
      billingMonth: claim.billingMonth,
      createdBy: actor._id,
      verifiedBy: actor._id,
      occurredAt: now,
      description: `Rent payment approved (${claim.paidTo}) UTR ${claim.utrNumber} — ${receiptNumber}`,
    });

    const evalRes = evaluateSubscriptionStatus(
      subscription,
      now,
      settings.reminderDaysBeforeDue
    );
    subscription.totalAmount = evalRes.totalAmount;
    subscription.status = evalRes.status;
    await subscription.save();

    await notifyUser({
      userId: claim.tenantId,
      title: "Payment Approved",
      message: `${formatINR(claim.amountPaid)} verified (Receipt ${receiptNumber}). Remaining due: ${formatINR(evalRes.outstanding)}.`,
      category: "PAYMENT",
      relatedEntityType: "PaymentClaim",
      relatedEntityId: claim._id,
      actionUrl: "/tenant/payments?tab=claims",
    });

    if (tenant?.email && settings.emailNotificationsEnabled) {
      await enqueueEmailOutbox({
        recipientUserId: tenant._id,
        recipientEmail: tenant.email,
        template: "PAYMENT_APPROVED",
        subject: `Payment Receipt ${receiptNumber} — ${settings.pgName}`,
        payload: {
          pgName: settings.pgName,
          tenantName: tenant.name,
          amountFormatted: formatINR(claim.amountPaid),
          utrNumber: claim.utrNumber,
          billingMonth: claim.billingMonth,
          receiptNumber,
          remainingFormatted: formatINR(evalRes.outstanding),
        },
        relatedEntityType: "PaymentClaim",
        relatedEntityId: claim._id,
        idempotencyKey: `claim-approved:${claim._id}`,
      });
    }

    await recordAuditLog({
      actor,
      action: "PAYMENT_CLAIM_APPROVED",
      entityType: "PaymentClaim",
      entityId: claim._id,
      summary: `Approved ${formatINR(claim.amountPaid)} claim (${claim.utrNumber}) for ${claim.tenantName}`,
      metadata: { receiptNumber, paidTo: claim.paidTo, remaining: evalRes.outstanding },
      request,
    });

    return { claim, subscription, remainingDue: evalRes.outstanding };
  }

  // REJECT
  await notifyUser({
    userId: claim.tenantId,
    title: "Payment Claim Rejected",
    message: `Claim for ${formatINR(claim.amountPaid)} (UTR ${claim.utrNumber}) rejected: ${claim.rejectionReason}`,
    category: "PAYMENT",
    relatedEntityType: "PaymentClaim",
    relatedEntityId: claim._id,
    actionUrl: "/tenant/payments?tab=claims",
  });

  if (tenant?.email && settings.emailNotificationsEnabled) {
    await enqueueEmailOutbox({
      recipientUserId: tenant._id,
      recipientEmail: tenant.email,
      template: "PAYMENT_REJECTED",
      subject: `Payment Claim Rejected — ${settings.pgName}`,
      payload: {
        pgName: settings.pgName,
        tenantName: tenant.name,
        amountFormatted: formatINR(claim.amountPaid),
        utrNumber: claim.utrNumber,
        billingMonth: claim.billingMonth,
        reason: claim.rejectionReason,
      },
      relatedEntityType: "PaymentClaim",
      relatedEntityId: claim._id,
      idempotencyKey: `claim-rejected:${claim._id}`,
    });
  }

  await recordAuditLog({
    actor,
    action: "PAYMENT_CLAIM_REJECTED",
    entityType: "PaymentClaim",
    entityId: claim._id,
    summary: `Rejected ${formatINR(claim.amountPaid)} claim (${claim.utrNumber}): ${claim.rejectionReason}`,
    metadata: { paidTo: claim.paidTo },
    request,
  });

  return { claim };
}
