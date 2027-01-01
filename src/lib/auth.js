import crypto from "crypto";
import { getEnv } from "./env.js";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_DAYS,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifySessionToken,
} from "./jwtEdge.js";

export {
  SESSION_COOKIE_NAME,
  SESSION_TTL_DAYS,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifySessionToken,
};

/**
 * Hash a 4-digit PIN or 6-digit recovery code using scrypt with a 16-byte random salt.
 */
export function hashSecret(secret) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(secret), salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/**
 * Constant-time verification of PIN or recovery code against scrypt hash.
 */
export function verifySecret(secret, storedHash) {
  if (!storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(String(secret), salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

/**
 * AES-256-GCM encryption for sensitive KYC numbers at rest.
 */
export function encryptSensitive(plaintext) {
  if (!plaintext) return "";
  const keyHex = getEnv().kycEncryptionKey;
  if (!keyHex || keyHex.length !== 64) {
    throw new Error("KYC_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).");
  }
  const key = Buffer.from(keyHex, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSensitive(ciphertext) {
  if (!ciphertext) return "";
  const keyHex = getEnv().kycEncryptionKey;
  if (!keyHex || keyHex.length !== 64) {
    throw new Error("KYC_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).");
  }
  const [ivHex, tagHex, dataHex] = String(ciphertext).split(":");
  if (!ivHex || !tagHex || !dataHex) return "";
  const key = Buffer.from(keyHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function maskKycNumber(raw) {
  const cleaned = String(raw || "").replace(/\s+/g, "");
  if (!cleaned) return "";
  if (cleaned.length <= 4) return "X".repeat(cleaned.length);
  const last4 = cleaned.slice(-4);
  return `${"X".repeat(Math.max(4, cleaned.length - 4))}-${last4}`;
}

export function generateSixDigitCode() {
  return String(crypto.randomInt(100000, 1000000));
}

export function buildSessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  const { isProd } = getEnv();
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge,
    expires: maxAge > 0 ? new Date(Date.now() + maxAge * 1000) : new Date(0),
  };
}
