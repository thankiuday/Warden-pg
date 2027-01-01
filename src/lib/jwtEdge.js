import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "warden_pg_session";
export const SESSION_TTL_DAYS = 30;
export const SESSION_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60; // 30 days

function getJwtKey() {
  const isProd = process.env.NODE_ENV === "production";
  const secret =
    process.env.JWT_SECRET ||
    (isProd ? "" : "dev-only-jwt-secret-change-in-production-32chars");
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be configured and at least 32 characters long.");
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken({ userId, role, jti, tokenVersion }) {
  return new SignJWT({
    sub: String(userId),
    role,
    jti,
    tv: tokenVersion,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getJwtKey());
}

export async function verifySessionToken(token) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), {
      algorithms: ["HS256"],
    });
    if (!payload?.sub || !payload?.role || !payload?.jti) return null;
    return {
      userId: String(payload.sub),
      role: String(payload.role),
      jti: String(payload.jti),
      tokenVersion: Number(payload.tv || 1),
    };
  } catch {
    return null;
  }
}
