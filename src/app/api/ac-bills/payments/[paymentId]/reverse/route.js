import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { reverseLedgerEntry } from "@/lib/ledger.js";
import { formatINR } from "@/lib/money.js";
import { requireRole } from "@/lib/rbac.js";
import { computeAcReadingPaymentStatus } from "@/lib/services/acElectricityService.js";
import { notifyUser } from "@/lib/services/notificationService.js";
import { AcBillPaymentClaim, LedgerEntry, MeterReading } from "@/models/index.js";

const reverseSchema = z.object({
  reason: z.string().trim().min(3, "Enter a reason (minimum 3 characters)").max(300),
});

/**
 * Owner-only safe reversal of an APPROVED AC bill payment claim.
 */
export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { paymentId } = await context.params;
    if (!mongoose.isValidObjectId(paymentId)) {
      throw new AppError("Invalid AC payment ID.", 400, "INVALID_ID");
    }

    const body = await request.json();
    const { reason } = reverseSchema.parse(body);

    const claim = await AcBillPaymentClaim.findOneAndUpdate(
      { _id: paymentId, status: "APPROVED" },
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
      const exists = await AcBillPaymentClaim.findById(paymentId).lean();
      if (!exists) throw new AppError("AC payment claim not found.", 404, "NOT_FOUND");
      throw new AppError("Only APPROVED AC payments can be reversed.", 409, "INVALID_STATE");
    }

    if (claim.receiptNumber) {
      const escapedReceipt = String(claim.receiptNumber).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const originalEntry = await LedgerEntry.findOne({
        type: "ELECTRICITY_COLLECTION",
        description: { $regex: escapedReceipt },
      }).lean();
      if (originalEntry) {
        await reverseLedgerEntry({
          originalEntryId: originalEntry._id,
          actorId: actor._id,
          reason,
        });
      }
    }

    const reading = await MeterReading.findById(claim.meterReadingId);
    if (reading) {
      const coveredSet = new Set((claim.coveredTenantIds || []).map(String));
      for (const alloc of reading.allocations) {
        if (coveredSet.has(String(alloc.tenantId))) {
          alloc.status = "UNPAID";
          alloc.paidAt = null;
          alloc.paidByTenantId = null;
          alloc.paidByTenantName = "";
          alloc.receiptNumber = "";
          alloc.activeClaimId = null;
        }
      }
      reading.status = computeAcReadingPaymentStatus(reading.allocations);
      await reading.save();
    }

    for (const share of claim.coveredShares || []) {
      await notifyUser({
        userId: share.tenantId,
        title: "AC Bill Payment Reversed",
        message: `Your AC bill payment for Room ${claim.roomNumber} (${claim.receiptNumber || claim.periodLabel}) was reversed: ${reason}.`,
        category: "PAYMENT",
        relatedEntityType: "AcBillPaymentClaim",
        relatedEntityId: claim._id,
        actionUrl: "/tenant/payments?tab=ac-bills",
      });
    }

    await recordAuditLog({
      actor,
      action: "AC_BILL_PAYMENT_REVERSED",
      entityType: "AcBillPaymentClaim",
      entityId: claim._id,
      summary: `Reversed AC bill payment ${formatINR(claim.amountPaidPaise)} for Room ${claim.roomNumber}: ${reason}`,
      request,
    });

    return okResponse({ claim, reading }, "AC payment reversed and shares unlocked");
  } catch (err) {
    return handleApiError(err);
  }
}
