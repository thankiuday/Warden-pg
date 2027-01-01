import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { recordAuditLog } from "@/lib/audit.js";
import { formatINR } from "@/lib/money.js";
import {
  notifyAcReadingTenants,
  syncRoomLastMeterReading,
} from "@/lib/services/acElectricityService.js";
import { MeterReading } from "@/models/index.js";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid meter reading ID.", 400, "INVALID_ID");
    }

    const reading = await MeterReading.findOneAndUpdate(
      { _id: id, status: { $in: ["PENDING_APPROVAL", "RECORDED", "FLAGGED"] } },
      { $set: { status: "SENT", approvedBy: actor._id, approvedAt: new Date() } },
      { new: true }
    );

    if (!reading) {
      const exists = await MeterReading.findById(id).lean();
      if (!exists) throw new AppError("AC meter reading not found.", 404, "NOT_FOUND");
      throw new AppError("This AC meter reading has already been approved and sent.", 409, "ALREADY_SENT");
    }

    // Update room's lastMeterReading & notify tenants directly — NEVER modifies monthly rent Subscription
    await syncRoomLastMeterReading(reading);
    await notifyAcReadingTenants(reading);

    const periodText = reading.periodLabel || reading.billingMonth;
    await recordAuditLog({
      actor,
      action: "AC_METER_APPROVED_AND_SENT",
      entityType: "MeterReading",
      entityId: reading._id,
      summary: `Approved & sent AC bill for Room ${reading.roomNumber} (${periodText}): ${formatINR(reading.totalBillPaise)} to ${reading.allocations.length} tenant(s)`,
      request,
    });

    return okResponse(
      { reading },
      `AC bill approved and sent to ${reading.allocations.length} roommate(s).`
    );
  } catch (err) {
    return handleApiError(err);
  }
}
