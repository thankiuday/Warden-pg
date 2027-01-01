import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { evaluateSubscriptionStatus } from "@/lib/billing.js";
import { recordAuditLog } from "@/lib/audit.js";
import { notifyUser } from "@/lib/services/notificationService.js";
import { formatINR } from "@/lib/money.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { MeterReading, Room, RoomBed, Subscription } from "@/models/index.js";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid meter reading ID.", 400, "INVALID_ID");
    }

    const reading = await MeterReading.findOneAndUpdate(
      { _id: id, status: { $in: ["RECORDED", "FLAGGED"] } },
      { $set: { status: "BILLED", approvedBy: actor._id, approvedAt: new Date() } },
      { new: true }
    );

    if (!reading) {
      const exists = await MeterReading.findById(id).lean();
      if (!exists) throw new AppError("Meter reading not found.", 404, "NOT_FOUND");
      throw new AppError("This meter reading has already been billed.", 409, "ALREADY_BILLED");
    }

    const settings = await getEffectiveSettingsForBuilding(reading.buildingId);

    // Update room and room beds' lastMeterReading (scoped to buildingId when roomId is absent)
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

    // Attach electricity share to each occupant's active/matching subscription
    for (const alloc of reading.allocations) {
      if (alloc.amountPaise <= 0) continue;

      let sub = await Subscription.findOne({
        tenantId: alloc.tenantId,
        billingMonth: reading.billingMonth,
      });

      if (!sub) {
        sub = await Subscription.findOne({
          tenantId: alloc.tenantId,
          status: { $ne: "CLOSED" },
        }).sort({ cycleStart: -1 });
      }

      if (sub) {
        sub.electricityShare = Number(sub.electricityShare || 0) + Number(alloc.amountPaise);
        const evalRes = evaluateSubscriptionStatus(
          sub,
          new Date(),
          settings.reminderDaysBeforeDue
        );
        sub.totalAmount = evalRes.totalAmount;
        sub.status = evalRes.status;
        await sub.save();

        alloc.subscriptionId = sub._id;

        await notifyUser({
          userId: alloc.tenantId,
          title: "Electricity Share Added",
          message: `${formatINR(alloc.amountPaise)} electricity share for ${reading.billingMonth} (Room ${reading.roomNumber}) added to your bill.`,
          category: "PAYMENT",
          relatedEntityType: "Subscription",
          relatedEntityId: sub._id,
          actionUrl: "/tenant/payments",
        });
      }
    }

    await reading.save();

    await recordAuditLog({
      actor,
      action: "METER_READING_APPROVED_AND_BILLED",
      entityType: "MeterReading",
      entityId: reading._id,
      summary: `Approved & billed Room ${reading.roomNumber} (${reading.billingMonth}): ${formatINR(reading.totalBillPaise)}`,
      request,
    });

    return okResponse({ reading }, "Electricity bill approved and attached to tenant dues");
  } catch (err) {
    return handleApiError(err);
  }
}
