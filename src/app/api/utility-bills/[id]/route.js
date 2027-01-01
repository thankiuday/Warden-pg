import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { parseIstDateString } from "@/lib/ist.js";
import { formatINR, rupeesToPaise } from "@/lib/money.js";
import { assertCanAccessBuilding, requireRole } from "@/lib/rbac.js";
import { deleteRemoteResource } from "@/lib/cloudinary.js";
import { safeDeleteLocalFile } from "@/lib/upload.js";
import { updateUtilityBillSchema } from "@/lib/validators.js";
import { BuildingUtilityBill } from "@/models/index.js";

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid utility bill ID.", 400, "INVALID_ID");
    }

    const body = await request.json();
    const parsed = updateUtilityBillSchema.parse(body);

    const bill = await BuildingUtilityBill.findById(id);
    if (!bill) throw new AppError("Utility bill not found.", 404, "NOT_FOUND");
    assertCanAccessBuilding(actor, bill.buildingId);

    if (parsed.totalUnits !== undefined) {
      bill.totalUnits =
        parsed.totalUnits === "" || parsed.totalUnits === null ? null : Number(parsed.totalUnits);
    }
    if (parsed.billAmountRupees !== undefined) {
      bill.billAmountPaise = rupeesToPaise(parsed.billAmountRupees);
    }
    if (parsed.dueDate !== undefined) {
      bill.dueDate = parsed.dueDate ? parseIstDateString(parsed.dueDate) : null;
    }
    if (parsed.paymentRef !== undefined) bill.paymentRef = parsed.paymentRef;
    if (parsed.notes !== undefined) bill.notes = parsed.notes;
    if (parsed.status !== undefined) {
      bill.status = parsed.status;
      bill.paidAt = parsed.status === "PAID" ? bill.paidAt || new Date() : null;
    }
    bill.updatedBy = actor._id;
    await bill.save();

    await recordAuditLog({
      actor,
      action: "UTILITY_BILL_UPDATED",
      entityType: "BuildingUtilityBill",
      entityId: bill._id,
      summary: `Updated ${bill.buildingName} (${bill.periodLabel}) utility bill — ${bill.status} (${formatINR(bill.billAmountPaise)})`,
      request,
    });

    return okResponse(
      { bill: { ...bill.toObject(), _id: String(bill._id), buildingId: String(bill.buildingId) } },
      bill.status === "PAID" ? "Marked building bill as Paid" : "Building bill updated"
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid utility bill ID.", 400, "INVALID_ID");
    }

    const bill = await BuildingUtilityBill.findById(id).select("+localPhotoPath");
    if (!bill) throw new AppError("Utility bill not found.", 404, "NOT_FOUND");

    await BuildingUtilityBill.deleteOne({ _id: bill._id });
    if (bill.localPhotoPath) await safeDeleteLocalFile(bill.localPhotoPath);
    if (bill.cloudinaryPublicId) {
      const resourceType = bill.mimeType === "application/pdf" ? "raw" : "image";
      await deleteRemoteResource(bill.cloudinaryPublicId, resourceType).catch(() => {});
    }

    await recordAuditLog({
      actor,
      action: "UTILITY_BILL_DELETED",
      entityType: "BuildingUtilityBill",
      entityId: bill._id,
      summary: `Deleted utility bill for ${bill.buildingName} (${bill.periodLabel})`,
      request,
    });

    return okResponse({ deleted: true }, "Utility bill deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
