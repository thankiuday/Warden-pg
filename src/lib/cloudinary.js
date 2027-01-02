import { v2 as cloudinary } from "cloudinary";
import { AppError } from "./apiResponse.js";
import { getEnv } from "./env.js";

function configureCloudinary() {
  const { cloudinary: cfg } = getEnv();
  const cloudName = String(cfg.cloudName || "").trim();
  const apiKey = String(cfg.apiKey || "").trim();
  const apiSecret = String(cfg.apiSecret || "").trim();
  const baseFolder = String(cfg.baseFolder || "warden-pg").trim().replace(/^\/+|\/+$/g, "");
  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  return { cloudName, apiKey, apiSecret, baseFolder };
}

export function isCloudinaryConfigured() {
  const { cloudinary: cfg } = getEnv();
  return Boolean(cfg.cloudName && cfg.apiKey && cfg.apiSecret);
}

/**
 * Upload a local file to Cloudinary and verify the remote object exists before returning.
 */
export async function uploadAndVerifyFile({
  localPath,
  subFolder = "archives",
  resourceType = "auto",
  publicId = undefined,
}) {
  const cfg = configureCloudinary();
  if (!cfg) {
    throw new Error("Cloudinary credentials are not configured.");
  }

  const folder = `${cfg.baseFolder}/${subFolder}`;
  const result = await cloudinary.uploader.upload(localPath, {
    folder,
    resource_type: resourceType,
    public_id: publicId,
    overwrite: true,
    use_filename: !publicId,
  });

  if (!result?.public_id || !result?.secure_url) {
    throw new Error("Cloudinary upload did not return valid metadata.");
  }

  // Verify existence explicitly before caller marks local file safe to prune
  const verified = await verifyRemoteResourceExists(result.public_id, result.resource_type || resourceType);
  if (!verified) {
    throw new Error(`Cloudinary remote verification failed for ${result.public_id}`);
  }

  return {
    publicId: result.public_id,
    secureUrl: result.secure_url,
    resourceType: result.resource_type,
    bytes: result.bytes,
  };
}

/**
 * Upload an in-memory buffer directly to Cloudinary (used on serverless platforms like Vercel
 * where local filesystem storage is ephemeral/read-only).
 */
export async function uploadBufferAndVerify({
  buffer,
  subFolder = "uploads",
  resourceType = "image",
  publicId = undefined,
}) {
  const cfg = configureCloudinary();
  if (!cfg) {
    throw new Error("Cloudinary credentials are not configured.");
  }

  const folder = `${cfg.baseFolder}/${subFolder}`;
  let result;
  try {
    result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: resourceType,
          public_id: publicId,
          overwrite: true,
        },
        (err, res) => {
          if (err) return reject(err);
          return resolve(res);
        }
      );
      stream.end(buffer);
    });
  } catch (err) {
    const httpCode = err?.http_code || err?.error?.http_code || 502;
    const rawMsg = err?.message || err?.error?.message || "Cloudinary upload failed";
    console.error("[CLOUDINARY_UPLOAD_ERROR]", {
      httpCode,
      name: err?.name,
      message: rawMsg,
      folder,
      resourceType,
    });
    if (httpCode === 401 || httpCode === 403) {
      throw new AppError(
        `Cloud storage upload was rejected by Cloudinary (HTTP ${httpCode}). Verify CLOUDINARY_API_KEY has upload/create permissions and credentials are valid.`,
        502,
        "STORAGE_UPLOAD_FORBIDDEN"
      );
    }
    throw new AppError(
      `Cloud storage upload failed (${rawMsg}). Please try again.`,
      502,
      "STORAGE_UPLOAD_FAILED"
    );
  }

  if (!result?.public_id || !result?.secure_url) {
    throw new Error("Cloudinary upload did not return valid metadata.");
  }

  return {
    publicId: result.public_id,
    secureUrl: result.secure_url,
    resourceType: result.resource_type || resourceType,
    bytes: result.bytes,
  };
}

export async function verifyRemoteResourceExists(publicId, resourceType = "image") {
  const cfg = configureCloudinary();
  if (!cfg) return false;
  try {
    const res = await cloudinary.api.resource(publicId, {
      resource_type: resourceType === "auto" ? "image" : resourceType,
    });
    return Boolean(res && res.public_id === publicId);
  } catch {
    return false;
  }
}

export async function deleteRemoteResource(publicId, resourceType = "raw") {
  const cfg = configureCloudinary();
  if (!cfg) return false;
  try {
    const res = await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
    return res?.result === "ok" || res?.result === "not found";
  } catch {
    return false;
  }
}
