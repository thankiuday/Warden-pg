import { after } from "next/server";
import { connectDB } from "@/lib/db.js";
import { getEnv } from "@/lib/env.js";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { generateSixDigitCode, hashSecret } from "@/lib/auth.js";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit.js";
import { assertSameOrigin } from "@/lib/rbac.js";
import { recoveryRequestSchema } from "@/lib/validators.js";
import { enqueueEmailOutbox, processOutboxBatch } from "@/lib/mailer.js";
import { recordAuditLog } from "@/lib/audit.js";
import { getOrCreatePgSettings } from "@/lib/services/settingsService.js";
import { User } from "@/models/index.js";

export async function POST(request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rate = checkRateLimit(`recovery-req:${ip}`, { maxRequests: 5, windowMs: 15 * 60_000 });
    if (!rate.allowed) {
      throw new AppError(
        `Too many recovery requests. Please wait ${rate.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const body = await request.json();
    const { phone } = recoveryRequestSchema.parse(body);

    const phoneRate = checkRateLimit(`recovery-req-phone:${phone}`, {
      maxRequests: 3,
      windowMs: 15 * 60_000,
    });
    if (!phoneRate.allowed) {
      throw new AppError(
        `Too many recovery requests for this number. Please wait ${phoneRate.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    await connectDB();
    const user = await User.findOne({ phone, status: "ACTIVE", isDeleted: { $ne: true } });

    if (user && user.email) {
      const code = generateSixDigitCode();
      user.recoveryCodeHash = hashSecret(code);
      user.recoveryCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
      user.recoveryCodeAttempts = 0;
      await user.save();

      const settings = await getOrCreatePgSettings();
      await enqueueEmailOutbox({
        recipientUserId: user._id,
        recipientEmail: user.email,
        template: "PIN_RECOVERY",
        subject: `${settings.pgName} — Your 6-Digit PIN Recovery Code`,
        payload: {
          pgName: settings.pgName,
          code,
        },
        relatedEntityType: "User",
        relatedEntityId: user._id,
      });

      await recordAuditLog({
        actor: user,
        action: "PIN_RECOVERY_REQUESTED",
        entityType: "User",
        entityId: user._id,
        summary: `Requested 6-digit email recovery code for ${user.name}`,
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
    }

    // Generic message so account/email existence is not enumerated
    return okResponse(
      null,
      "If your registered account has a verified email address, a 6-digit recovery code has been queued."
    );
  } catch (err) {
    return handleApiError(err);
  }
}
