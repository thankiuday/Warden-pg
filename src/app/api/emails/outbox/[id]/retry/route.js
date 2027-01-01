import { after } from "next/server";
import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { connectDB } from "@/lib/db.js";
import { getEnv } from "@/lib/env.js";
import { processOutboxBatch } from "@/lib/mailer.js";
import { requireRole } from "@/lib/rbac.js";
import { NotificationOutbox } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid email log ID.", 400, "INVALID_ID");
    }

    await connectDB();
    const existing = await NotificationOutbox.findById(id).lean();
    if (!existing) throw new AppError("Email record not found.", 404, "NOT_FOUND");
    if (existing.template === "PIN_RECOVERY") {
      throw new AppError(
        "PIN recovery OTP emails cannot be retried. Ask the user to request a new code.",
        400,
        "OTP_RETRY_FORBIDDEN"
      );
    }
    if (existing.status === "SENT") {
      throw new AppError("This email has already been sent.", 409, "ALREADY_SENT");
    }
    if (existing.status === "PROCESSING") {
      throw new AppError("This email is currently being processed.", 409, "ALREADY_PROCESSING");
    }

    const item = await NotificationOutbox.findOneAndUpdate(
      { _id: id, status: { $in: ["FAILED", "DEAD"] }, template: { $ne: "PIN_RECOVERY" } },
      {
        $set: {
          status: "PENDING",
          retryCount: 0,
          nextRetryAt: new Date(),
          lastError: "",
        },
      },
      { new: true }
    );
    if (!item) {
      throw new AppError("Email status changed concurrently. Please refresh.", 409, "CONCURRENT_RETRY");
    }

    await recordAuditLog({
      actor,
      action: "EMAIL_OUTBOX_RETRIED",
      entityType: "NotificationOutbox",
      entityId: item._id,
      summary: `Re-queued failed email to ${item.recipientEmail} (${item.template})`,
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

    return okResponse({ id: String(item._id) }, `Re-queued email to ${item.recipientEmail}`);
  } catch (err) {
    return handleApiError(err);
  }
}
