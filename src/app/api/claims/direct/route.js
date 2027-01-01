import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { evaluateSubscriptionStatus } from "@/lib/billing.js";
import { createLedgerEntry, generateTxRef } from "@/lib/ledger.js";
import { formatINR, rupeesToPaise } from "@/lib/money.js";
import { requireRole } from "@/lib/rbac.js";
import { notifyUser } from "@/lib/services/notificationService.js";
import { getOrCreatePgSettings } from "@/lib/services/settingsService.js";
import { PaymentClaim, Subscription, User } from "@/models/index.js";

const directRentSchema = z.object({
  subscriptionId: z.string().min(1),
  amountRupees: z.coerce.number().positive().max(500000),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER"]).default("CASH"),
  utrNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^\d{12}$/, "UTR must be a valid 12-digit reference")
    .optional()
    .default(""),
  note: z.string().trim().max(240).optional().default(""),
});

/**
 * Owner-only direct payment entry (Cash / offline UPI / bank transfer).
 * Records an immediately APPROVED PaymentClaim + immutable RENT_COLLECTION LedgerEntry.
 */
export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();
    const parsed = directRentSchema.parse(body);

    if (!mongoose.isValidObjectId(parsed.subscriptionId)) {
      throw new AppError("Invalid subscription ID.", 400, "INVALID_ID");
    }

    const amountPaise = rupeesToPaise(parsed.amountRupees);
    if (amountPaise < 100) {
      throw new AppError("Minimum payment amount is ₹1.", 400, "INVALID_AMOUNT");
    }

    const subscription = await Subscription.findById(parsed.subscriptionId);
    if (!subscription) throw new AppError("Billing cycle not found.", 404, "NOT_FOUND");
    if (subscription.status === "CLOSED") {
      throw new AppError("This billing cycle is already fully paid.", 400, "ALREADY_PAID");
    }

    const outstanding = Math.max(
      0,
      Number(subscription.totalAmount || 0) - Number(subscription.paidAmount || 0)
    );
    if (amountPaise > outstanding) {
      throw new AppError(
        `Amount (${formatINR(amountPaise)}) exceeds remaining due (${formatINR(outstanding)}).`,
        400,
        "OVERPAYMENT_NOT_ALLOWED"
      );
    }

    if (parsed.utrNumber) {
      const dup = await PaymentClaim.findOne({
        utrNumber: parsed.utrNumber,
        status: { $in: ["PENDING", "APPROVED"] },
      }).lean();
      if (dup) {
        throw new AppError("This 12-digit UTR number has already been recorded.", 409, "DUPLICATE_UTR");
      }
    }

    const tenant = await User.findById(subscription.tenantId).lean();
    if (!tenant) throw new AppError("Tenant not found.", 404, "NOT_FOUND");

    const settings = await getOrCreatePgSettings();
    const now = new Date();
    const receiptNumber = generateTxRef("RCP");

    const claim = await PaymentClaim.create({
      subscriptionId: subscription._id,
      tenantId: tenant._id,
      tenantName: tenant.name,
      buildingId: subscription.buildingId || tenant.currentBuildingId || null,
      buildingName: subscription.buildingName || tenant.buildingName || "",
      roomNumber: subscription.roomNumber,
      bedNumber: subscription.bedNumber,
      billingMonth: subscription.billingMonth,
      amountPaid: amountPaise,
      paidTo: "OWNER",
      utrNumber: parsed.utrNumber || "",
      status: "APPROVED",
      verifiedBy: actor._id,
      verifiedAt: now,
      receiptNumber,
    });

    subscription.paidAmount = Number(subscription.paidAmount || 0) + amountPaise;
    const evalRes = evaluateSubscriptionStatus(subscription, now, settings.reminderDaysBeforeDue);
    subscription.totalAmount = evalRes.totalAmount;
    subscription.status = evalRes.status;
    await subscription.save();

    await createLedgerEntry({
      type: "RENT_COLLECTION",
      amount: amountPaise,
      direction: "CREDIT",
      accountBucket: "OWNER_UPI",
      tenantId: tenant._id,
      buildingId: claim.buildingId || null,
      claimId: claim._id,
      subscriptionId: subscription._id,
      billingMonth: claim.billingMonth,
      createdBy: actor._id,
      verifiedBy: actor._id,
      occurredAt: now,
      description: `Direct rent recorded by Owner (${parsed.paymentMode})${parsed.note ? `: ${parsed.note}` : ""} — ${receiptNumber}`,
    });

    await notifyUser({
      userId: tenant._id,
      title: "Rent Payment Recorded",
      message: `${formatINR(amountPaise)} (${parsed.paymentMode}) recorded by Owner (Receipt ${receiptNumber}). Remaining due: ${formatINR(evalRes.outstanding)}.`,
      category: "PAYMENT",
      relatedEntityType: "PaymentClaim",
      relatedEntityId: claim._id,
      actionUrl: "/tenant/payments",
    });

    await recordAuditLog({
      actor,
      action: "DIRECT_RENT_PAYMENT_RECORDED",
      entityType: "PaymentClaim",
      entityId: claim._id,
      summary: `Owner recorded direct ${parsed.paymentMode} rent ${formatINR(amountPaise)} for ${tenant.name} (${receiptNumber})`,
      request,
    });

    return okResponse(
      { claim, subscription, remainingDue: evalRes.outstanding },
      `Direct payment recorded (Receipt ${receiptNumber})`,
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
