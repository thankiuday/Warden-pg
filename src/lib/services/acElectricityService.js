import mongoose from "mongoose";
import {
  AcBillPaymentClaim,
  MeterReading,
  PaymentClaim,
  PaymentReceiver,
  Room,
  RoomBed,
} from "../../models/index.js";
import { AppError } from "../apiResponse.js";
import { recordAuditLog } from "../audit.js";
import { createLedgerEntry, generateTxRef } from "../ledger.js";
import { formatINR } from "../money.js";
import { cleanupUploadedFile, saveUploadedFile } from "../upload.js";
import { getOrCreatePgSettings } from "./settingsService.js";
import { notifyRoles, notifyUser } from "./notificationService.js";

/**
 * Recompute an AC MeterReading's overall status based on its allocation payment statuses.
 */
export function computeAcReadingPaymentStatus(allocations = []) {
  const billable = allocations.filter((a) => Number(a.amountPaise || 0) > 0);
  if (billable.length === 0) return "PAID";
  const paidCount = billable.filter((a) => a.status === "PAID").length;
  if (paidCount === billable.length) return "PAID";
  if (paidCount > 0) return "PARTIALLY_PAID";
  return "SENT";
}

/**
 * Update Room & RoomBed lastMeterReading (only when using meter-diff mode).
 */
export async function syncRoomLastMeterReading(reading) {
  if (reading.entryMode === "DIRECT_UNITS") return;
  if (reading.roomId) {
    await Promise.all([
      Room.updateOne(
        { _id: reading.roomId },
        { $set: { lastMeterReading: reading.currentReading } }
      ),
      RoomBed.updateMany(
        { roomId: reading.roomId },
        { $set: { lastMeterReading: reading.currentReading } }
      ),
    ]);
  } else {
    await RoomBed.updateMany(
      {
        ...(reading.buildingId ? { buildingId: reading.buildingId } : {}),
        roomNumber: reading.roomNumber,
      },
      { $set: { lastMeterReading: reading.currentReading } }
    );
  }
}

/**
 * Notify all tenants allocated on an AC room reading (called ONLY after Owner approval/send).
 */
export async function notifyAcReadingTenants(reading) {
  const periodText = reading.periodLabel || reading.billingMonth;
  for (const alloc of reading.allocations || []) {
    if (Number(alloc.amountPaise || 0) <= 0) continue;
    await notifyUser({
      userId: alloc.tenantId,
      title: `AC Bill — Room ${reading.roomNumber}`,
      message: `Your AC electricity share for ${periodText} is ${formatINR(alloc.amountPaise)} (Room total: ${formatINR(reading.totalBillPaise)}, ${reading.unitsConsumed} units). Tap to pay your share or the full room bill.`,
      category: "PAYMENT",
      relatedEntityType: "MeterReading",
      relatedEntityId: reading._id,
      actionUrl: "/tenant/payments?tab=ac-bills",
    });
  }
}

/**
 * Submit a tenant payment proof for an AC room bill ("SELF" or "ALL_ROOMMATES").
 * Atomically locks targeted allocations from UNPAID -> PENDING_VERIFICATION to prevent double payments.
 */
export async function submitAcBillPaymentClaim({
  actor,
  meterReadingId,
  data,
  file = null,
  request = null,
}) {
  if (!mongoose.isValidObjectId(meterReadingId)) {
    throw new AppError("Invalid AC bill ID.", 400, "INVALID_ID");
  }

  const settings = await getOrCreatePgSettings();
  const reading = await MeterReading.findById(meterReadingId);
  if (!reading) {
    throw new AppError("AC electricity bill not found.", 404, "NOT_FOUND");
  }

  if (!["SENT", "PARTIALLY_PAID"].includes(reading.status)) {
    if (reading.status === "PAID") {
      throw new AppError("This AC electricity bill is already fully paid.", 400, "ALREADY_PAID");
    }
    throw new AppError(
      "This AC electricity bill is not ready for payment yet.",
      400,
      "BILL_NOT_SENT"
    );
  }

  const myIndex = (reading.allocations || []).findIndex(
    (a) => String(a.tenantId) === String(actor._id)
  );
  if (myIndex === -1) {
    throw new AppError("You are not included in this room's AC bill.", 403, "TENANT_ISOLATION");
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

  if (settings.requirePaymentScreenshot && !file) {
    throw new AppError(
      "Payment screenshot is required by PG policy.",
      400,
      "SCREENSHOT_REQUIRED"
    );
  }

  // Prevent duplicate UTR across BOTH rent claims and AC bill claims
  if (normalizedUtr) {
    const [dupRent, dupAc] = await Promise.all([
      PaymentClaim.findOne({
        utrNumber: normalizedUtr,
        status: { $in: ["PENDING", "APPROVED"] },
      }).lean(),
      AcBillPaymentClaim.findOne({
        utrNumber: normalizedUtr,
        status: { $in: ["PENDING", "APPROVED"] },
      }).lean(),
    ]);
    if (dupRent || dupAc) {
      throw new AppError(
        "This 12-digit UTR number has already been submitted.",
        409,
        "DUPLICATE_UTR"
      );
    }
  }

  // Resolve Owner payment QR receiver
  let receiver = null;
  if (data.receiverId && mongoose.isValidObjectId(data.receiverId)) {
    receiver = await PaymentReceiver.findOne({
      _id: data.receiverId,
      role: "OWNER",
      isActive: true,
    }).lean();
  } else {
    receiver = await PaymentReceiver.findOne({ role: "OWNER", isActive: true }).lean();
  }
  if (!receiver) {
    throw new AppError(
      "Owner payment QR is currently unavailable. Please contact the PG Owner.",
      400,
      "RECEIVER_INACTIVE"
    );
  }

  const scope = data.paymentScope === "ALL_ROOMMATES" ? "ALL_ROOMMATES" : "SELF";
  const targetAllocs =
    scope === "ALL_ROOMMATES"
      ? (reading.allocations || []).filter(
          (a) => Number(a.amountPaise || 0) > 0 && (a.status || "UNPAID") === "UNPAID"
        )
      : [reading.allocations[myIndex]].filter(
          (a) => Number(a.amountPaise || 0) > 0 && (a.status || "UNPAID") === "UNPAID"
        );

  if (targetAllocs.length === 0) {
    throw new AppError(
      scope === "ALL_ROOMMATES"
        ? "All roommate shares are already paid or pending verification."
        : "Your share is already paid or pending verification.",
      409,
      "SHARE_UNAVAILABLE"
    );
  }

  const targetIds = targetAllocs.map((a) => a.tenantId);
  const amountPaidPaise = targetAllocs.reduce((s, a) => s + Number(a.amountPaise || 0), 0);
  if (amountPaidPaise < 100) {
    throw new AppError("Minimum AC bill payment claim amount is ₹1.", 400, "INVALID_AMOUNT");
  }

  let savedFile = null;
  if (file) {
    savedFile = await saveUploadedFile({
      file,
      category: "ac-payment",
      monthKey: reading.billingMonth,
      allowPdf: false,
    });
  }

  // Reserve a new ObjectId so we can atomically lock allocations in a single query
  const newClaimId = new mongoose.Types.ObjectId();

  // Build atomic filter: every targeted tenantId must currently be UNPAID (or missing status)
  const lockFilter = {
    _id: reading._id,
    status: { $in: ["SENT", "PARTIALLY_PAID"] },
    $and: targetIds.map((tid) => ({
      allocations: {
        $elemMatch: {
          tenantId: tid,
          $or: [{ status: "UNPAID" }, { status: { $exists: false } }],
        },
      },
    })),
  };

  const lockSet = {};
  const lockArrayFilters = [];
  targetIds.forEach((tid, idx) => {
    const key = `t${idx}`;
    lockSet[`allocations.$[${key}].status`] = "PENDING_VERIFICATION";
    lockSet[`allocations.$[${key}].activeClaimId`] = newClaimId;
    lockArrayFilters.push({ [`${key}.tenantId`]: tid });
  });

  const locked = await MeterReading.findOneAndUpdate(
    lockFilter,
    { $set: lockSet },
    { arrayFilters: lockArrayFilters, new: true }
  );

  if (!locked) {
    if (savedFile) await cleanupUploadedFile(savedFile);
    throw new AppError(
      "One or more selected roommate shares were just paid or submitted by someone else. Please refresh.",
      409,
      "CONCURRENT_PAYMENT"
    );
  }

  try {
    const claim = await AcBillPaymentClaim.create({
      _id: newClaimId,
      meterReadingId: reading._id,
      buildingId: reading.buildingId || null,
      buildingName: reading.buildingName || "",
      roomId: reading.roomId || null,
      roomNumber: reading.roomNumber,
      billingMonth: reading.billingMonth,
      periodLabel: reading.periodLabel || reading.billingMonth,
      payerTenantId: actor._id,
      payerTenantName: actor.name,
      paymentScope: scope,
      coveredTenantIds: targetIds,
      coveredShares: targetAllocs.map((a) => ({
        tenantId: a.tenantId,
        tenantName: a.tenantName,
        bedNumber: a.bedNumber,
        amountPaise: Number(a.amountPaise || 0),
      })),
      amountPaidPaise,
      paidTo: "OWNER",
      receiverId: receiver._id,
      utrNumber: normalizedUtr,
      localFilePath: savedFile?.relativePath || "",
      cloudinaryUrl: savedFile?.cloudinaryUrl || "",
      cloudinaryPublicId: savedFile?.cloudinaryPublicId || "",
      mimeType: savedFile?.mimeType || "",
      fileSize: savedFile?.fileSize || 0,
      status: "PENDING",
    });

    await notifyRoles({
      roles: ["OWNER"],
      title: "New AC Bill Payment Proof",
      message: `${actor.name} (Room ${reading.roomNumber}) submitted ${formatINR(amountPaidPaise)} for ${reading.periodLabel || reading.billingMonth} (${scope === "ALL_ROOMMATES" ? `covering ${targetAllocs.length} tenant(s)` : "own share"}${normalizedUtr ? `, UTR: ${normalizedUtr}` : ""}).`,
      category: "PAYMENT",
      relatedEntityType: "AcBillPaymentClaim",
      relatedEntityId: claim._id,
      actionUrl: "/owner/electricity?tab=payments",
    });

    await recordAuditLog({
      actor,
      action: "AC_BILL_PAYMENT_SUBMITTED",
      entityType: "AcBillPaymentClaim",
      entityId: claim._id,
      summary: `Submitted AC bill payment ${formatINR(amountPaidPaise)} for Room ${reading.roomNumber} (${scope})`,
      metadata: {
        meterReadingId: String(reading._id),
        coveredCount: targetAllocs.length,
        paymentScope: scope,
      },
      request,
    });

    return claim;
  } catch (err) {
    // Roll back allocation locks and uploaded file if claim creation fails
    const unlockSet = {};
    const unlockArrayFilters = [];
    targetIds.forEach((tid, idx) => {
      const key = `u${idx}`;
      unlockSet[`allocations.$[${key}].status`] = "UNPAID";
      unlockSet[`allocations.$[${key}].activeClaimId`] = null;
      unlockArrayFilters.push({ [`${key}.tenantId`]: tid, [`${key}.activeClaimId`]: newClaimId });
    });
    await MeterReading.updateOne(
      { _id: reading._id },
      { $set: unlockSet },
      { arrayFilters: unlockArrayFilters }
    ).catch(() => null);
    if (savedFile) await cleanupUploadedFile(savedFile);
    throw err;
  }
}

/**
 * Owner-only verification of an AC bill payment claim.
 * Approve -> marks covered shares PAID, records immutable ELECTRICITY_COLLECTION ledger entry, notifies all covered tenants.
 * Reject -> unlocks covered shares back to UNPAID and notifies payer.
 */
export async function verifyAcBillPaymentClaim({
  actor,
  paymentId,
  decision,
  rejectionReason = "",
  request = null,
}) {
  if (actor.role !== "OWNER") {
    throw new AppError("Only the PG Owner can verify AC bill payments.", 403, "FORBIDDEN");
  }
  if (!mongoose.isValidObjectId(paymentId)) {
    throw new AppError("Invalid AC payment ID.", 400, "INVALID_ID");
  }

  const safeReason = typeof rejectionReason === "string" ? rejectionReason.trim() : "";
  if (decision === "REJECT" && safeReason.length < 3) {
    throw new AppError(
      "A clear rejection reason (minimum 3 characters) is required.",
      400,
      "REASON_REQUIRED"
    );
  }

  const existing = await AcBillPaymentClaim.findById(paymentId).lean();
  if (!existing) {
    throw new AppError("AC payment claim not found.", 404, "NOT_FOUND");
  }
  if (existing.status !== "PENDING") {
    throw new AppError(
      `This AC payment claim has already been ${existing.status.toLowerCase()}.`,
      409,
      "CLAIM_ALREADY_PROCESSED"
    );
  }

  const now = new Date();
  const receiptNumber = decision === "APPROVE" ? generateTxRef("ACR") : "";

  const claim = await AcBillPaymentClaim.findOneAndUpdate(
    { _id: paymentId, status: "PENDING" },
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
    throw new AppError("AC payment claim was already processed.", 409, "CONCURRENT_VERIFICATION");
  }

  const reading = await MeterReading.findById(claim.meterReadingId);
  const coveredSet = new Set((claim.coveredTenantIds || []).map(String));

  if (decision === "APPROVE") {
    if (reading) {
      for (const alloc of reading.allocations) {
        if (coveredSet.has(String(alloc.tenantId))) {
          alloc.status = "PAID";
          alloc.paidAt = now;
          alloc.paidByTenantId = claim.payerTenantId;
          alloc.paidByTenantName = claim.payerTenantName;
          alloc.activeClaimId = null;
          alloc.receiptNumber = receiptNumber;
        }
      }
      reading.status = computeAcReadingPaymentStatus(reading.allocations);
      await reading.save();
    }

    await createLedgerEntry({
      type: "ELECTRICITY_COLLECTION",
      amount: claim.amountPaidPaise,
      direction: "CREDIT",
      accountBucket: "OWNER_UPI",
      tenantId: claim.payerTenantId,
      buildingId: claim.buildingId || null,
      billingMonth: claim.billingMonth,
      createdBy: actor._id,
      verifiedBy: actor._id,
      occurredAt: now,
      description: `AC electricity approved for Room ${claim.roomNumber} (${claim.periodLabel || claim.billingMonth}) by ${claim.payerTenantName} (${claim.paymentScope === "ALL_ROOMMATES" ? `all ${claim.coveredShares.length} shares` : "own share"})${claim.utrNumber ? ` UTR ${claim.utrNumber}` : ""} — ${receiptNumber}`,
    });

    const periodText = claim.periodLabel || claim.billingMonth;
    for (const share of claim.coveredShares || []) {
      const isPayer = String(share.tenantId) === String(claim.payerTenantId);
      await notifyUser({
        userId: share.tenantId,
        title: "AC Bill Payment Approved",
        message: isPayer
          ? `Your AC bill payment of ${formatINR(claim.amountPaidPaise)} for Room ${claim.roomNumber} (${periodText}) is approved (Receipt ${receiptNumber}).`
          : `Your AC bill share of ${formatINR(share.amountPaise)} for Room ${claim.roomNumber} (${periodText}) was paid by ${claim.payerTenantName} and approved (Receipt ${receiptNumber}).`,
        category: "PAYMENT",
        relatedEntityType: "AcBillPaymentClaim",
        relatedEntityId: claim._id,
        actionUrl: "/tenant/payments?tab=ac-bills",
      });
    }

    await recordAuditLog({
      actor,
      action: "AC_BILL_PAYMENT_APPROVED",
      entityType: "AcBillPaymentClaim",
      entityId: claim._id,
      summary: `Approved AC bill payment ${formatINR(claim.amountPaidPaise)} for Room ${claim.roomNumber} (${claim.payerTenantName}, ${claim.coveredShares.length} tenant(s))`,
      metadata: { receiptNumber, paymentScope: claim.paymentScope },
      request,
    });

    return { claim, reading };
  }

  // REJECT -> unlock covered shares back to UNPAID
  if (reading) {
    for (const alloc of reading.allocations) {
      if (coveredSet.has(String(alloc.tenantId)) && alloc.status === "PENDING_VERIFICATION") {
        alloc.status = "UNPAID";
        alloc.activeClaimId = null;
      }
    }
    await reading.save();
  }

  await notifyUser({
    userId: claim.payerTenantId,
    title: "AC Bill Payment Rejected",
    message: `Your AC bill claim of ${formatINR(claim.amountPaidPaise)} for Room ${claim.roomNumber} was rejected: ${claim.rejectionReason}`,
    category: "PAYMENT",
    relatedEntityType: "AcBillPaymentClaim",
    relatedEntityId: claim._id,
    actionUrl: "/tenant/payments?tab=ac-bills",
  });

  await recordAuditLog({
    actor,
    action: "AC_BILL_PAYMENT_REJECTED",
    entityType: "AcBillPaymentClaim",
    entityId: claim._id,
    summary: `Rejected AC bill payment ${formatINR(claim.amountPaidPaise)} for Room ${claim.roomNumber}: ${claim.rejectionReason}`,
    request,
  });

  return { claim, reading };
}
