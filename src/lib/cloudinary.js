import { v2 as cloudinary } from "cloudinary";
import { getEnv } from "./env.js";

function configureCloudinary() {
  const { cloudinary: cfg } = getEnv();
  if (!cfg.cloudName || !cfg.apiKey || !cfg.apiSecret) {
    return null;
  }
  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true,
  });
  return cfg;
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
  const result = await new Promise((resolve, reject) => {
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
