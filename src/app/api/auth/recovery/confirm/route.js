import { connectDB } from "@/lib/db.js";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { hashSecret, verifySecret } from "@/lib/auth.js";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit.js";
import { assertSameOrigin } from "@/lib/rbac.js";
import { recoveryConfirmSchema } from "@/lib/validators.js";
import { recordAuditLog } from "@/lib/audit.js";
import { Session, User } from "@/models/index.js";

export async function POST(request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const ipRate = checkRateLimit(`recovery-confirm-ip:${ip}`, {
      maxRequests: 10,
      windowMs: 15 * 60_000,
    });
    if (!ipRate.allowed) {
      throw new AppError(
        `Too many verification attempts. Please wait ${ipRate.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const body = await request.json();
    const { phone, code, newPin } = recoveryConfirmSchema.parse(body);

    const phoneRate = checkRateLimit(`recovery-confirm-phone:${phone}`, {
      maxRequests: 5,
      windowMs: 15 * 60_000,
    });
    if (!phoneRate.allowed) {
      throw new AppError(
        `Too many verification attempts for this number. Please wait ${phoneRate.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    await connectDB();
    const now = new Date();

    // Atomically reserve one verification attempt BEFORE checking hash
    const user = await User.findOneAndUpdate(
      {
        phone,
        status: "ACTIVE",
        isDeleted: { $ne: true },
        recoveryCodeHash: { $ne: "" },
        recoveryCodeExpiresAt: { $gt: now },
        recoveryCodeAttempts: { $lt: 5 },
      },
      { $inc: { recoveryCodeAttempts: 1 } },
      { new: true }
    ).select("+recoveryCodeHash +recoveryCodeExpiresAt +recoveryCodeAttempts");

    if (!user) {
      throw new AppError("Recovery code is invalid or expired.", 400, "INVALID_RECOVERY_CODE");
    }

    const valid = verifySecret(code, user.recoveryCodeHash);
    if (!valid) {
      if (Number(user.recoveryCodeAttempts || 0) >= 5) {
        user.recoveryCodeHash = "";
        user.recoveryCodeExpiresAt = null;
        await user.save();
        throw new AppError(
          "Maximum verification attempts exceeded. Request a new code.",
          429,
          "RECOVERY_ATTEMPTS_EXCEEDED"
        );
      }
      throw new AppError("Invalid 6-digit recovery code.", 400, "INVALID_RECOVERY_CODE");
    }

    // Consume recovery code, update PIN, revoke all existing sessions
    user.pinHash = hashSecret(newPin);
    user.recoveryCodeHash = "";
    user.recoveryCodeExpiresAt = null;
    user.recoveryCodeAttempts = 0;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.tokenVersion = Number(user.tokenVersion || 1) + 1;
    await user.save();

    await Session.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );

    await recordAuditLog({
      actor: user,
      action: "PIN_RECOVERED_BY_EMAIL",
      entityType: "User",
      entityId: user._id,
      summary: `PIN reset via 6-digit email recovery for ${user.name}; all sessions revoked`,
      request,
    });

    return okResponse(null, "PIN updated successfully. Please log in with your new 4-digit PIN.");
  } catch (err) {
    return handleApiError(err);
  }
}
