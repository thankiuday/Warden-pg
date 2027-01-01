import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { createLedgerEntry, generateTxRef } from "@/lib/ledger.js";
import { formatINR } from "@/lib/money.js";
import { requireRole } from "@/lib/rbac.js";
import { computeAcReadingPaymentStatus } from "@/lib/services/acElectricityService.js";
import { notifyUser } from "@/lib/services/notificationService.js";
import { AcBillPaymentClaim, MeterReading } from "@/models/index.js";

const directAcSchema = z.object({
  tenantId: z.string().optional(),
  paymentScope: z.enum(["SELF", "ALL_ROOMMATES"]).default("ALL_ROOMMATES"),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER"]).default("CASH"),
  utrNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^\d{12}$/, "UTR must be a valid 12-digit reference")
    .optional()
    .default(""),
});

/**
 * Owner-only direct Cash/offline payment entry for an AC room bill.
 */
export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid AC bill ID.", 400, "INVALID_ID");
    }

    const body = await request.json();
    const parsed = directAcSchema.parse(body);

    const reading = await MeterReading.findById(id);
    if (!reading) throw new AppError("AC bill not found.", 404, "NOT_FOUND");
    if (!["SENT", "PARTIALLY_PAID"].includes(reading.status)) {
      throw new AppError("Only SENT or PARTIALLY_PAID AC bills can be paid.", 400, "INVALID_STATE");
    }

    const targetAllocs =
      parsed.paymentScope === "ALL_ROOMMATES"
        ? (reading.allocations || []).filter(
            (a) => Number(a.amountPaise || 0) > 0 && (a.status || "UNPAID") === "UNPAID"
          )
        : (reading.allocations || []).filter(
            (a) =>
              String(a.tenantId) === String(parsed.tenantId) &&
              Number(a.amountPaise || 0) > 0 &&
              (a.status || "UNPAID") === "UNPAID"
          );

    if (targetAllocs.length === 0) {
      throw new AppError("No matching unpaid AC bill shares found.", 409, "SHARE_UNAVAILABLE");
    }

    const primaryPayer = targetAllocs[0];
    const isBulkMulti = parsed.paymentScope === "ALL_ROOMMATES" && targetAllocs.length > 1;
    const amountPaidPaise = targetAllocs.reduce((s, a) => s + Number(a.amountPaise || 0), 0);
    const now = new Date();
    const receiptNumber = generateTxRef("ACR");

    const claim = await AcBillPaymentClaim.create({
      meterReadingId: reading._id,
      buildingId: reading.buildingId || null,
      buildingName: reading.buildingName || "",
      roomId: reading.roomId || null,
      roomNumber: reading.roomNumber,
      billingMonth: reading.billingMonth,
      periodLabel: reading.periodLabel || reading.billingMonth,
      payerTenantId: primaryPayer.tenantId,
      payerTenantName: isBulkMulti
        ? `Owner Direct (${parsed.paymentMode})`
        : primaryPayer.tenantName,
      paymentScope: isBulkMulti ? "ALL_ROOMMATES" : "SELF",
      coveredTenantIds: targetAllocs.map((a) => a.tenantId),
      coveredShares: targetAllocs.map((a) => ({
        tenantId: a.tenantId,
        tenantName: a.tenantName,
        bedNumber: a.bedNumber,
        amountPaise: Number(a.amountPaise || 0),
      })),
      amountPaidPaise,
      paidTo: "OWNER",
      utrNumber: parsed.utrNumber || "",
      status: "APPROVED",
      verifiedBy: actor._id,
      verifiedAt: now,
      receiptNumber,
    });

    const coveredSet = new Set(targetAllocs.map((a) => String(a.tenantId)));
    for (const alloc of reading.allocations) {
      if (coveredSet.has(String(alloc.tenantId))) {
        alloc.status = "PAID";
        alloc.paidAt = now;
        alloc.paidByTenantId = isBulkMulti ? null : primaryPayer.tenantId;
        alloc.paidByTenantName = isBulkMulti
          ? `Owner Direct (${parsed.paymentMode})`
          : `${primaryPayer.tenantName} (${parsed.paymentMode})`;
        alloc.activeClaimId = null;
        alloc.receiptNumber = receiptNumber;
      }
    }
    reading.status = computeAcReadingPaymentStatus(reading.allocations);
    await reading.save();

    await createLedgerEntry({
      type: "ELECTRICITY_COLLECTION",
      amount: amountPaidPaise,
      direction: "CREDIT",
      accountBucket: "OWNER_UPI",
      tenantId: isBulkMulti ? null : primaryPayer.tenantId,
      buildingId: reading.buildingId || null,
      billingMonth: reading.billingMonth,
      createdBy: actor._id,
      verifiedBy: actor._id,
      occurredAt: now,
      description: `Direct AC electricity recorded (${parsed.paymentMode}) for Room ${reading.roomNumber} (${reading.periodLabel || reading.billingMonth}) covering ${targetAllocs.map((a) => a.tenantName).join(", ")} — ${receiptNumber}`,
    });

    for (const share of targetAllocs) {
      await notifyUser({
        userId: share.tenantId,
        title: "AC Bill Marked Paid",
        message: `Your AC bill share of ${formatINR(share.amountPaise)} for Room ${reading.roomNumber} was recorded as paid (${parsed.paymentMode}, Receipt ${receiptNumber}).`,
        category: "PAYMENT",
        relatedEntityType: "AcBillPaymentClaim",
        relatedEntityId: claim._id,
        actionUrl: "/tenant/payments?tab=ac-bills",
      });
    }

    await recordAuditLog({
      actor,
      action: "DIRECT_AC_PAYMENT_RECORDED",
      entityType: "AcBillPaymentClaim",
      entityId: claim._id,
      summary: `Owner recorded direct ${parsed.paymentMode} AC bill ${formatINR(amountPaidPaise)} for Room ${reading.roomNumber} (${receiptNumber})`,
      request,
    });

    return okResponse({ claim, reading }, `AC bill marked paid (${receiptNumber})`, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
