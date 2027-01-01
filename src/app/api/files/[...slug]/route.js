import fs from "fs/promises";
import path from "path";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse.js";
import { assertCanAccessFile, requireAuth } from "@/lib/rbac.js";
import { resolveSafeUploadPath } from "@/lib/upload.js";
import {
  AcBillPaymentClaim,
  BuildingUtilityBill,
  Expense,
  MeterReading,
  PaymentClaim,
  PaymentReceiver,
  RoomChecklist,
  Ticket,
  User,
} from "@/models/index.js";

export const dynamic = "force-dynamic";

const ALLOWED_MIME_TYPES = new Set([
  "image/webp",
  "image/png",
  "image/jpeg",
  "application/pdf",
]);

function guessContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".webp") return "image/webp";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".pdf") return "application/pdf";
  return "application/octet-stream";
}

function isSafeCloudinaryUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export async function GET(request, context) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const params = await context.params;
    const slug = params?.slug || [];
    if (!Array.isArray(slug) || slug.length !== 2) {
      throw new AppError("Invalid file request.", 400, "BAD_REQUEST");
    }
    const [kind, recordId] = slug;

    if (!kind || !recordId || !mongoose.isValidObjectId(recordId)) {
      throw new AppError("Invalid file request.", 400, "BAD_REQUEST");
    }

    let localPath = "";
    let cloudinaryFallback = "";
    let mimeType = "";

    if (kind === "kyc") {
      const target = await User.findById(recordId).select("+kycLocalPath").lean();
      if (!target) throw new AppError("Record not found.", 404, "NOT_FOUND");
      assertCanAccessFile(actor, "KYC", target);
      localPath = target.kycLocalPath;
      cloudinaryFallback = target.kycCloudinaryUrl || "";
    } else if (kind === "claims") {
      const claim = await PaymentClaim.findById(recordId).select("+localFilePath").lean();
      if (!claim) throw new AppError("Payment proof not found.", 404, "NOT_FOUND");
      assertCanAccessFile(actor, "PAYMENT_CLAIM", claim);
      localPath = claim.localFilePath;
      cloudinaryFallback = claim.cloudinaryUrl;
      mimeType = claim.mimeType;
    } else if (kind === "tickets") {
      const ticket = await Ticket.findById(recordId).select("+localImagePath").lean();
      if (!ticket) throw new AppError("Ticket attachment not found.", 404, "NOT_FOUND");
      assertCanAccessFile(actor, "TICKET", ticket);
      localPath = ticket.localImagePath;
      cloudinaryFallback = ticket.cloudinaryUrl;
    } else if (kind === "expenses") {
      const expense = await Expense.findById(recordId).select("+localBillPhotoPath").lean();
      if (!expense) throw new AppError("Expense bill not found.", 404, "NOT_FOUND");
      assertCanAccessFile(actor, "EXPENSE", expense);
      localPath = expense.localBillPhotoPath;
      cloudinaryFallback = expense.cloudinaryUrl;
    } else if (kind === "utility-bills") {
      const bill = await BuildingUtilityBill.findById(recordId).select("+localPhotoPath").lean();
      if (!bill) throw new AppError("Utility bill photo not found.", 404, "NOT_FOUND");
      assertCanAccessFile(actor, "UTILITY_BILL", bill);
      localPath = bill.localPhotoPath;
      cloudinaryFallback = bill.cloudinaryUrl;
      mimeType = bill.mimeType;
    } else if (kind === "ac-meters") {
      const reading = await MeterReading.findById(recordId).select("+localPhotoPath").lean();
      if (!reading) throw new AppError("Meter photo not found.", 404, "NOT_FOUND");
      assertCanAccessFile(actor, "AC_METER_PHOTO", reading);
      localPath = reading.localPhotoPath;
      cloudinaryFallback = reading.cloudinaryUrl;
      mimeType = reading.mimeType;
    } else if (kind === "ac-payments") {
      const claim = await AcBillPaymentClaim.findById(recordId).select("+localFilePath").lean();
      if (!claim) throw new AppError("AC payment proof not found.", 404, "NOT_FOUND");
      assertCanAccessFile(actor, "AC_PAYMENT_PROOF", claim);
      localPath = claim.localFilePath;
      cloudinaryFallback = claim.cloudinaryUrl;
      mimeType = claim.mimeType;
    } else if (kind === "checklists") {
      const cl = await RoomChecklist.findById(recordId).select("+localPhotoPath").lean();
      if (!cl) throw new AppError("Checklist photo not found.", 404, "NOT_FOUND");
      assertCanAccessFile(actor, "CHECKLIST", cl);
      localPath = cl.localPhotoPath;
      cloudinaryFallback = cl.cloudinaryUrl;
      mimeType = cl.mimeType;
    } else if (kind === "qr") {
      const receiver = await PaymentReceiver.findById(recordId).select("+localQrPath").lean();
      if (!receiver) throw new AppError("Payment QR not found.", 404, "NOT_FOUND");
      assertCanAccessFile(actor, "PAYMENT_QR", receiver);
      localPath = receiver.localQrPath;
      cloudinaryFallback = receiver.cloudinaryUrl || "";
    } else {
      throw new AppError("Unsupported file category.", 400, "INVALID_FILE_CATEGORY");
    }

    if (localPath) {
      try {
        const abs = resolveSafeUploadPath(localPath);
        const buf = await fs.readFile(abs);
        const guessed = guessContentType(abs);
        const safeMime = ALLOWED_MIME_TYPES.has(mimeType)
          ? mimeType
          : ALLOWED_MIME_TYPES.has(guessed)
            ? guessed
            : "application/octet-stream";
        const isPdf = safeMime === "application/pdf";
        return new NextResponse(buf, {
          status: 200,
          headers: {
            "Content-Type": safeMime,
            "Content-Disposition": isPdf ? "attachment" : "inline",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "private, max-age=300",
            "X-Content-Type-Options": "nosniff",
          },
        });
      } catch {
        // Fall through to Cloudinary archive if local file was pruned after archival
      }
    }

    if (cloudinaryFallback && isSafeCloudinaryUrl(cloudinaryFallback)) {
      return NextResponse.redirect(cloudinaryFallback);
    }

    throw new AppError("File not found.", 404, "FILE_NOT_FOUND");
  } catch (err) {
    return handleApiError(err);
  }
}
