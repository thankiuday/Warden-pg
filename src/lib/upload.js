import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { getEnv } from "./env.js";
import { getMonthKey } from "./ist.js";
import { AppError } from "./apiResponse.js";
import {
  deleteRemoteResource,
  isCloudinaryConfigured,
  uploadBufferAndVerify,
} from "./cloudinary.js";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB raw upload cap
const TARGET_WEBP_BYTES = 80 * 1024; // ~80 KB target
const MAX_IMAGE_WIDTH = 1000;

/**
 * Inspect magic bytes to verify genuine file type instead of trusting client headers/extensions.
 */
export function detectMimeFromMagicBytes(buffer) {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  // GIF: GIF87a or GIF89a
  const header6 = buffer.subarray(0, 6).toString("ascii");
  if (header6 === "GIF87a" || header6 === "GIF89a") {
    return "image/gif";
  }
  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "application/pdf";
  }

  return null;
}

/**
 * Resolve and validate a path inside UPLOAD_ROOT to prevent path traversal.
 */
export function resolveSafeUploadPath(relativePath) {
  const { uploadRoot } = getEnv();
  const rootResolved = path.resolve(uploadRoot);
  const fullPath = path.resolve(rootResolved, relativePath);
  if (fullPath !== rootResolved && !fullPath.startsWith(rootResolved + path.sep)) {
    throw new AppError("Invalid file path.", 400, "INVALID_FILE_PATH");
  }
  return fullPath;
}

async function compressToTargetWebP(buffer) {
  const meta = await sharp(buffer, {
    failOn: "error",
    limitInputPixels: 40_000_000,
    pages: 1,
  }).metadata();
  if (!meta.width || !meta.height || meta.width > 6000 || meta.height > 6000) {
    throw new AppError("Invalid or oversized image dimensions.", 400, "INVALID_IMAGE_DIMENSIONS");
  }

  const qualities = [78, 65, 52, 40, 30];
  let bestBuffer = null;

  for (const quality of qualities) {
    const out = await sharp(buffer, { limitInputPixels: 40_000_000, pages: 1 })
      .rotate()
      .resize({ width: MAX_IMAGE_WIDTH, withoutEnlargement: true })
      .webp({ quality, effort: 4 })
      .toBuffer();

    bestBuffer = out;
    if (out.length <= TARGET_WEBP_BYTES) {
      return out;
    }
  }

  return bestBuffer;
}

export function shouldUseCloudinaryStorage() {
  const { storageMode } = getEnv();
  return storageMode === "cloudinary" && isCloudinaryConfigured();
}

/**
 * Process and persist an uploaded file:
 * - On VPS (`STORAGE_MODE=local`): writes to <UPLOAD_ROOT>/YYYY-MM/<category>-<uuid>.<ext>.
 * - On Vercel / serverless (`STORAGE_MODE=cloudinary` + Cloudinary env configured):
 *   uploads directly to Cloudinary so files persist across cold starts and instances.
 */
export async function saveUploadedFile({
  file, // Web File or { buffer, originalName }
  category = "misc",
  monthKey = getMonthKey(),
  allowPdf = false,
  preserveOriginal = false,
}) {
  if (!file) {
    throw new AppError("No file provided.", 400, "FILE_REQUIRED");
  }

  if (typeof file.size === "number" && file.size > MAX_UPLOAD_BYTES) {
    throw new AppError("File size must be between 1 byte and 10 MB.", 400, "INVALID_FILE_SIZE");
  }

  let inputBuffer;
  if (Buffer.isBuffer(file.buffer)) {
    inputBuffer = file.buffer;
  } else if (typeof file.arrayBuffer === "function") {
    inputBuffer = Buffer.from(await file.arrayBuffer());
  } else {
    throw new AppError("Invalid upload payload.", 400, "INVALID_UPLOAD");
  }

  if (inputBuffer.length === 0 || inputBuffer.length > MAX_UPLOAD_BYTES) {
    throw new AppError("File size must be between 1 byte and 10 MB.", 400, "INVALID_FILE_SIZE");
  }

  const detectedMime = detectMimeFromMagicBytes(inputBuffer);
  const allowedImageMimes = ["image/jpeg", "image/png", "image/webp"];
  if (!detectedMime || (!allowedImageMimes.includes(detectedMime) && detectedMime !== "application/pdf")) {
    throw new AppError("Unsupported file format. Only JPG, PNG, WebP images are allowed.", 400, "UNSUPPORTED_FILE_TYPE");
  }

  if (detectedMime === "application/pdf" && !allowPdf) {
    throw new AppError("Only image files (JPG, PNG, WebP) are allowed here.", 400, "IMAGE_ONLY");
  }

  const safeMonth = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : getMonthKey();
  const safeCat = String(category).replace(/[^a-z0-9_-]/gi, "").toLowerCase() || "file";
  const uniqueId = crypto.randomUUID();

  let finalBuffer = inputBuffer;
  let finalMime = detectedMime;
  let ext = "bin";

  if (detectedMime === "application/pdf") {
    ext = "pdf";
  } else if (preserveOriginal) {
    ext = detectedMime === "image/png" ? "png" : detectedMime === "image/webp" ? "webp" : "jpg";
  } else {
    finalBuffer = await compressToTargetWebP(inputBuffer);
    finalMime = "image/webp";
    ext = "webp";
  }

  if (shouldUseCloudinaryStorage()) {
    const resourceType = finalMime === "application/pdf" ? "raw" : "image";
    const uploaded = await uploadBufferAndVerify({
      buffer: finalBuffer,
      subFolder: `uploads/${safeMonth}/${safeCat}`,
      resourceType,
      publicId: resourceType === "raw" ? `${safeCat}-${uniqueId}.${ext}` : `${safeCat}-${uniqueId}`,
    });

    return {
      relativePath: "",
      absolutePath: "",
      mimeType: finalMime,
      fileSize: finalBuffer.length,
      cloudinaryUrl: uploaded.secureUrl,
      cloudinaryPublicId: uploaded.publicId,
      cloudinaryResourceType: uploaded.resourceType || resourceType,
    };
  }

  const relativePath = path.join(safeMonth, `${safeCat}-${uniqueId}.${ext}`);
  const absolutePath = resolveSafeUploadPath(relativePath);

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, finalBuffer);

  return {
    relativePath: relativePath.replace(/\\/g, "/"),
    absolutePath,
    mimeType: finalMime,
    fileSize: finalBuffer.length,
    cloudinaryUrl: "",
    cloudinaryPublicId: "",
  };
}

/**
 * Best-effort cleanup of a newly uploaded file (local disk or Cloudinary) after a DB error.
 */
export async function cleanupUploadedFile(fileMeta) {
  if (!fileMeta) return false;
  if (fileMeta.relativePath) {
    return safeDeleteLocalFile(fileMeta.relativePath);
  }
  if (fileMeta.cloudinaryPublicId) {
    const resourceType =
      fileMeta.cloudinaryResourceType ||
      (fileMeta.mimeType === "application/pdf" ? "raw" : "image");
    return deleteRemoteResource(fileMeta.cloudinaryPublicId, resourceType);
  }
  return false;
}

export async function safeDeleteLocalFile(relativeOrAbsolutePath) {
  if (!relativeOrAbsolutePath) return false;
  try {
    const { uploadRoot } = getEnv();
    const rootResolved = path.resolve(uploadRoot);
    const target = path.isAbsolute(relativeOrAbsolutePath)
      ? path.resolve(relativeOrAbsolutePath)
      : resolveSafeUploadPath(relativeOrAbsolutePath);

    if (target !== rootResolved && !target.startsWith(rootResolved + path.sep)) {
      return false;
    }
    await fs.unlink(target);
    return true;
  } catch {
    return false;
  }
}
