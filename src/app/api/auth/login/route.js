import crypto from "crypto";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db.js";
import { handleApiError, AppError } from "@/lib/apiResponse.js";
import {
  buildSessionCookieOptions,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifySecret,
} from "@/lib/auth.js";
import { checkRateLimit, computeLockoutMs, getClientIp, resetRateLimit } from "@/lib/rateLimit.js";
import { assertSameOrigin, sanitizeUserForActor } from "@/lib/rbac.js";
import { loginSchema } from "@/lib/validators.js";
import { recordAuditLog } from "@/lib/audit.js";
import { Session, User } from "@/models/index.js";

export async function POST(request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);

    const ipRate = checkRateLimit(`login-ip:${ip}`, { maxRequests: 25, windowMs: 60_000 });
    if (!ipRate.allowed) {
      throw new AppError(
        `Too many login attempts. Please wait ${ipRate.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const body = await request.json();
    const { phone, pin } = loginSchema.parse(body);

    const phoneRate = checkRateLimit(`login-phone:${phone}`, { maxRequests: 10, windowMs: 60_000 });
    if (!phoneRate.allowed) {
      throw new AppError(
        `Too many attempts for this number. Try again in ${phoneRate.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    await connectDB();

    const user = await User.findOne({ phone }).select("+pinHash +failedLoginAttempts +lockUntil");
    if (!user) {
      // Dummy check to reduce timing side-channel for unknown mobile numbers
      verifySecret(pin, "00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000");
      await recordAuditLog({
        action: "LOGIN_FAILED",
        entityType: "User",
        summary: `Failed login attempt for unknown mobile ${phone}`,
        request,
      });
      throw new AppError("Invalid mobile number or 4-digit PIN.", 401, "INVALID_CREDENTIALS");
    }

    if (user.isDeleted || user.status !== "ACTIVE") {
      throw new AppError(
        "Your account is not active. Contact PG Owner or Warden.",
        403,
        "ACCOUNT_INACTIVE"
      );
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

    const isPinValid = verifySecret(pin, user.pinHash);
    if (!isPinValid) {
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
        actor: user,
        action: lockMs > 0 ? "LOGIN_LOCKED" : "LOGIN_FAILED",
        entityType: "User",
        entityId: user._id,
        summary: `Invalid PIN attempt #${nextAttempts} for ${user.name} (${phone})`,
        request,
      });

      throw new AppError("Invalid mobile number or 4-digit PIN.", 401, "INVALID_CREDENTIALS");
    }

    // Success: reset failure counters and create server-side Session
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.lastLoginAt = new Date();
    await user.save();

    resetRateLimit(`login-phone:${phone}`);

    const jti = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

    await Session.create({
      jti,
      userId: user._id,
      role: user.role,
      expiresAt,
      userAgent: (request.headers.get("user-agent") || "").slice(0, 240),
      ipAddress: ip,
    });

    const token = await signSessionToken({
      userId: user._id,
      role: user.role,
      jti,
      tokenVersion: user.tokenVersion || 1,
    });

    await recordAuditLog({
      actor: user,
      action: "LOGIN_SUCCESS",
      entityType: "User",
      entityId: user._id,
      summary: `${user.name} (${user.role}) logged in`,
      request,
    });

    const safeUser = sanitizeUserForActor(user.toObject(), user);
    const res = NextResponse.json({
      success: true,
      message: "Logged in successfully",
      errorCode: null,
      data: { user: safeUser },
    });

    const cookieOpts = buildSessionCookieOptions();
    res.cookies.set(cookieOpts.name, token, cookieOpts);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
