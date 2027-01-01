import { after } from "next/server";
import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { connectDB } from "@/lib/db.js";
import { getEnv } from "@/lib/env.js";
import { processOutboxBatch } from "@/lib/mailer.js";
import { requireRole } from "@/lib/rbac.js";
import { getOrCreatePgSettings } from "@/lib/services/settingsService.js";
import { queueRentInvoiceEmail } from "@/lib/services/rentEmailService.js";
import { PaymentReceiver, Subscription, User } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();
    const { subscriptionId } = body || {};

    if (!subscriptionId || !mongoose.isValidObjectId(subscriptionId)) {
      throw new AppError("Valid subscriptionId is required.", 400, "INVALID_ID");
    }

    await connectDB();
    const subscription = await Subscription.findById(subscriptionId).lean();
    if (!subscription) {
      throw new AppError("Billing cycle not found.", 404, "NOT_FOUND");
    }

    const [tenant, settings, activeReceivers] = await Promise.all([
      User.findById(subscription.tenantId).lean(),
      getOrCreatePgSettings(),
      PaymentReceiver.find({ isActive: true }).lean(),
    ]);

    if (!tenant || tenant.isDeleted) {
      throw new AppError("Tenant account not found or deleted.", 404, "NOT_FOUND");
    }

    if (!tenant.email) {
      throw new AppError(
        `${tenant.name} has no email address saved. Add their email in Profile before sending.`,
        400,
        "TENANT_EMAIL_MISSING"
      );
    }

    const stage =
      subscription.status === "OVERDUE"
        ? "OVERDUE"
        : subscription.status === "EXPIRING_SOON"
          ? "DUE_SOON"
          : "NEW_BILL";

    const res = await queueRentInvoiceEmail({
      subscription,
      tenant,
      settings,
      activeReceivers,
      stage,
      manual: true,
    });

    if (!res.queued) {
      throw new AppError("Could not queue rent email.", 500, "OUTBOX_ERROR");
    }

    await recordAuditLog({
      actor,
      action: "RENT_EMAIL_MANUAL_QUEUED",
      entityType: "Subscription",
      entityId: subscription._id,
      summary: `Manually queued rent invoice email to ${tenant.name} (${tenant.email})`,
      request,
    });

    if (getEnv().isVercel) {
      after(async () => {
        try {
          await connectDB();
          await processOutboxBatch({ limit: 5 });
        } catch (err) {
          console.error("[VERCEL_AFTER_OUTBOX_ERR]", err?.message);
        }
      });
    }

    return okResponse(
      { outboxId: String(res.outbox._id), to: tenant.email, stage },
      getEnv().isVercel
        ? `Rent email queued for ${tenant.email}. Delivery starts immediately.`
        : `Rent email queued for ${tenant.email}. Worker delivers within 1 minute.`
    );
  } catch (err) {
    return handleApiError(err);
  }
}
