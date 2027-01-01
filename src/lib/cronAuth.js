import crypto from "crypto";
import { AppError } from "./apiResponse.js";
import { getEnv } from "./env.js";

/**
 * Verify Vercel Cron (or external scheduler) Bearer token using constant-time comparison.
 */
export function assertCronAuthorized(request) {
  const { cronSecret } = getEnv();
  if (!cronSecret || cronSecret.length < 16) {
    throw new AppError(
      "CRON_SECRET is not configured on the server.",
      503,
      "CRON_NOT_CONFIGURED"
    );
  }

  const authHeader = request.headers.get("authorization") || "";
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new AppError("Unauthorized cron request.", 401, "UNAUTHORIZED");
  }
}
