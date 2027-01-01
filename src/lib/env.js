import path from "path";

/**
 * Centralized environment accessor with safe defaults and production checks.
 * Never hardcode secrets; throw clearly in production when required secrets are missing.
 */
export function getEnv() {
  const isProd = process.env.NODE_ENV === "production";
  const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pg_manager";

  const jwtSecret =
    process.env.JWT_SECRET ||
    (isProd ? "" : "dev-only-jwt-secret-change-in-production-32chars");
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must be configured and at least 32 characters long.");
  }

  const defaultUploadRoot =
    process.platform === "win32"
      ? path.resolve(process.cwd(), "..", "pg-app-uploads")
      : "/var/www/pg-app/uploads";

  const defaultBackupTmp =
    process.platform === "win32"
      ? path.resolve(process.cwd(), "..", "pg-app-backups")
      : "/var/www/pg-app/tmp-backups";

  return {
    nodeEnv: process.env.NODE_ENV || "development",
    isProd,
    appUrl: process.env.APP_URL || "http://localhost:3000",
    appVersion: process.env.APP_VERSION || "1.0.0",
    mongoUri,
    jwtSecret,
    kycEncryptionKey:
      process.env.KYC_ENCRYPTION_KEY ||
      (isProd ? "" : "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
    backupEncryptionKey:
      process.env.BACKUP_ENCRYPTION_KEY ||
      (isProd ? "" : "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"),
    uploadRoot: process.env.UPLOAD_ROOT || defaultUploadRoot,
    backupTmpDir: process.env.BACKUP_TMP_DIR || defaultBackupTmp,
    smtp: {
      host: process.env.SMTP_HOST || "",
      port: Number(process.env.SMTP_PORT || 465),
      secure: String(process.env.SMTP_SECURE ?? "true") === "true",
      user: process.env.SMTP_USER || "",
      pass: process.env.SMTP_PASS || "",
      from: process.env.SMTP_FROM || process.env.SMTP_USER || "noreply@warden-pg.local",
    },
    cloudinary: {
      cloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
      apiKey: process.env.CLOUDINARY_API_KEY || "",
      apiSecret: process.env.CLOUDINARY_API_SECRET || "",
      baseFolder: process.env.CLOUDINARY_BASE_FOLDER || "warden-pg",
    },
    assistant: {
      enabled: String(process.env.ASSISTANT_ENABLED || "").toLowerCase() === "true",
      apiKey: process.env.OPENROUTER_API_KEY || "",
      model: process.env.OPENROUTER_MODEL || "",
      fallbackModels: process.env.OPENROUTER_FALLBACK_MODELS || "",
      autoFreeModels: process.env.ASSISTANT_AUTO_FREE_MODELS,
      baseUrl: process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1",
      maxTokens: Number(process.env.OPENROUTER_MAX_TOKENS || 800),
      dailyLimit: Number(process.env.ASSISTANT_DAILY_LIMIT || 50),
      timeoutMs: Number(process.env.ASSISTANT_TIMEOUT_MS || 25000),
    },
  };
}
