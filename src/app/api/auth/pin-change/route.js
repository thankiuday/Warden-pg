import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { hashSecret, verifySecret } from "@/lib/auth.js";
import { checkRateLimit, computeLockoutMs, getClientIp, resetRateLimit } from "@/lib/rateLimit.js";
import { requireAuth } from "@/lib/rbac.js";
import { pinChangeSchema } from "@/lib/validators.js";
import { recordAuditLog } from "@/lib/audit.js";
import { Session, User } from "@/models/index.js";

export async function POST(request) {
  try {
    const { user: actor, session: currentSession } = await requireAuth(request);
    const ip = getClientIp(request);

    const ipRate = checkRateLimit(`pin-change-ip:${ip}`, {
      maxRequests: 10,
      windowMs: 15 * 60_000,
    });
    if (!ipRate.allowed) {
      throw new AppError(
        `Too many PIN change attempts. Please wait ${ipRate.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const userRate = checkRateLimit(`pin-change-user:${actor._id}`, {
      maxRequests: 5,
      windowMs: 15 * 60_000,
    });
    if (!userRate.allowed) {
      throw new AppError(
        `Too many PIN change attempts for your account. Please wait ${userRate.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const body = await request.json();
    const { currentPin, newPin } = pinChangeSchema.parse(body);

    const user = await User.findById(actor._id).select("+pinHash +failedLoginAttempts +lockUntil");
    if (!user || user.isDeleted || user.status !== "ACTIVE") {
      throw new AppError("Account is inactive or unavailable.", 403, "ACCOUNT_INACTIVE");
    }

    if (user.lockUntil && new Date(user.lockUntil) > new Date()) {
      const waitSeconds = Math.max(
        1,
        Math.ceil((new Date(user.lockUntil).getTime() - Date.now()) / 1000)
      );
      throw new AppError(
        `Account temporarily locked after failed attempts. Retry in ${waitSeconds}s.`,
        423,
        "ACCOUNT_LOCKED"
      );
    }

    const valid = verifySecret(currentPin, user.pinHash);
    if (!valid) {
      const bumped = await User.findOneAndUpdate(
        { _id: user._id },
        { $inc: { failedLoginAttempts: 1 } },
        { new: true }
      ).select("+failedLoginAttempts");
      const nextAttempts = Number(bumped?.failedLoginAttempts || 1);
      const lockMs = computeLockoutMs(nextAttempts);
      if (lockMs > 0) {
        await User.updateOne(
          { _id: user._id },
          { $set: { lockUntil: new Date(Date.now() + lockMs) } }
        );
      }
      await recordAuditLog({
        actor,
        action: "PIN_CHANGE_FAILED",
        entityType: "User",
        entityId: actor._id,
        summary: `Failed current PIN verification during self-service PIN change`,
        request,
      });
      throw new AppError("Current 4-digit PIN is incorrect.", 401, "INVALID_CURRENT_PIN");
    }

    user.pinHash = hashSecret(newPin);
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    resetRateLimit(`pin-change-user:${actor._id}`);

    // Revoke ALL OTHER active sessions while preserving the current session
    const revokeRes = await Session.updateMany(
      {
        userId: user._id,
        jti: { $ne: currentSession.jti },
        revokedAt: null,
      },
      { $set: { revokedAt: new Date() } }
    );

    await recordAuditLog({
      actor,
      action: "PIN_CHANGED_SELF",
      entityType: "User",
      entityId: user._id,
      summary: `${user.name} (${user.role}) changed their 4-digit PIN; revoked ${revokeRes.modifiedCount || 0} other session(s)`,
      request,
    });

    return okResponse(
      { revokedOtherSessions: revokeRes.modifiedCount || 0 },
      "PIN updated successfully. Other signed-in devices have been logged out."
    );
  } catch (err) {
    return handleApiError(err);
  }
}
