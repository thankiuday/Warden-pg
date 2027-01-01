import { AuditLog } from "../models/index.js";

const SENSITIVE_KEYS = new Set([
  "pin",
  "newPin",
  "currentPin",
  "pinHash",
  "recoveryCode",
  "recoveryCodeHash",
  "kycIdNumber",
  "kycIdEncrypted",
  "password",
  "smtpPass",
]);

function redactObject(obj) {
  if (!obj || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(redactObject);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) {
      out[k] = "[REDACTED]";
    } else if (v && typeof v === "object") {
      out[k] = redactObject(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function recordAuditLog({
  actor = null,
  action,
  entityType,
  entityId = "",
  summary,
  metadata = {},
  request = null,
  session = null,
}) {
  try {
    const ipAddress = request
      ? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        request.headers.get("x-real-ip") ||
        ""
      : "";
    const userAgent = request ? request.headers.get("user-agent") || "" : "";

    const doc = {
      actorId: actor?._id || null,
      actorRole: actor?.role || "SYSTEM",
      actorName: actor?.name || "System",
      action,
      entityType,
      entityId: String(entityId || ""),
      summary,
      metadata: redactObject(metadata),
      ipAddress,
      userAgent: userAgent.slice(0, 240),
    };

    if (session) {
      await AuditLog.create([doc], { session });
    } else {
      await AuditLog.create(doc);
    }
  } catch (err) {
    console.error("[AUDIT_LOG_ERROR]", err?.message);
  }
}
