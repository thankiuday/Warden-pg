import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { evaluateSubscriptionStatus } from "@/lib/billing.js";
import { reverseLedgerEntry } from "@/lib/ledger.js";
import { formatINR } from "@/lib/money.js";
import { requireRole } from "@/lib/rbac.js";
import { notifyUser } from "@/lib/services/notificationService.js";
import { getOrCreatePgSettings } from "@/lib/services/settingsService.js";
import { LedgerEntry, PaymentClaim, Subscription } from "@/models/index.js";

const reverseSchema = z.object({
  reason: z.string().trim().min(3, "Enter a reason (minimum 3 characters)").max(300),
});

/**
 * Owner-only safe reversal of an APPROVED rent PaymentClaim.
 * Creates an immutable REVERSAL LedgerEntry, decrements Subscription.paidAmount, and marks claim REJECTED.
 */
export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid payment claim ID.", 400, "INVALID_ID");
    }

    const body = await request.json();
    const { reason } = reverseSchema.parse(body);

    const claim = await PaymentClaim.findOneAndUpdate(
      { _id: id, status: "APPROVED" },
      {
        $set: {
          status: "REJECTED",
          rejectionReason: `Reversed: ${reason}`,
          verifiedBy: actor._id,
          verifiedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!claim) {
      const exists = await PaymentClaim.findById(id).lean();
      if (!exists) throw new AppError("Payment claim not found.", 404, "NOT_FOUND");
      throw new AppError("Only APPROVED payment claims can be reversed.", 409, "INVALID_STATE");
    }

    const originalEntry = await LedgerEntry.findOne({
      claimId: claim._id,
      type: "RENT_COLLECTION",
    }).lean();
    if (originalEntry) {
      await reverseLedgerEntry({
        originalEntryId: originalEntry._id,
        actorId: actor._id,
        reason,
      });
    }

    const subscription = await Subscription.findById(claim.subscriptionId);
    if (subscription) {
      const settings = await getOrCreatePgSettings();
      subscription.paidAmount = Math.max(
        0,
        Number(subscription.paidAmount || 0) - Number(claim.amountPaid || 0)
      );
      const evalRes = evaluateSubscriptionStatus(
        subscription,
        new Date(),
        settings.reminderDaysBeforeDue
      );
      subscription.totalAmount = evalRes.totalAmount;
      subscription.status = evalRes.status;
      await subscription.save();
    }

    await notifyUser({
      userId: claim.tenantId,
      title: "Payment Reversed",
      message: `Approved payment of ${formatINR(claim.amountPaid)} (${claim.receiptNumber || claim.billingMonth}) was reversed: ${reason}. Please contact the Owner if needed.`,
      category: "PAYMENT",
      relatedEntityType: "PaymentClaim",
      relatedEntityId: claim._id,
      actionUrl: "/tenant/payments",
    });

    await recordAuditLog({
      actor,
      action: "PAYMENT_CLAIM_REVERSED",
      entityType: "PaymentClaim",
      entityId: claim._id,
      summary: `Reversed ${formatINR(claim.amountPaid)} rent claim for ${claim.tenantName}: ${reason}`,
      request,
    });

    return okResponse({ claim, subscription }, "Payment reversed with offsetting ledger entry");
  } catch (err) {
    return handleApiError(err);
  }
}
