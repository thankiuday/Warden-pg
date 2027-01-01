/**
 * In-memory sliding-window rate limiter + progressive cooldown calculator.
 * Combined with MongoDB User.failedLoginAttempts & lockUntil for cross-restart account lockouts.
 */

const globalForRateLimit = globalThis;
if (!globalForRateLimit.__wardenPgRateLimits) {
  globalForRateLimit.__wardenPgRateLimits = new Map();
}

const store = globalForRateLimit.__wardenPgRateLimits;

export function checkRateLimit(key, { maxRequests = 20, windowMs = 60_000 } = {}) {
  const now = Date.now();
  const entry = store.get(key);

  if (!entry || entry.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, retryAfterSeconds: 0 };
  }

  if (entry.count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  entry.count += 1;
  return { allowed: true, remaining: maxRequests - entry.count, retryAfterSeconds: 0 };
}

export function resetRateLimit(key) {
  store.delete(key);
}

/**
 * Calculate progressive lockout duration after failed PIN attempts.
 * - 1-2 failures: no lock
 * - 3 failures: 30s cooldown
 * - 4 failures: 2 minutes cooldown
 * - 5+ failures: 15 minutes lockout
 */
export function computeLockoutMs(failedAttempts) {
  if (failedAttempts < 3) return 0;
  if (failedAttempts === 3) return 30 * 1000;
  if (failedAttempts === 4) return 2 * 60 * 1000;
  return 15 * 60 * 1000;
}

export function getClientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip") || "127.0.0.1";
}
