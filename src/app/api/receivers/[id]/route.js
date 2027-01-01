import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { connectDB } from "@/lib/db.js";
import { getMonthKey } from "@/lib/ist.js";
import { requireRole } from "@/lib/rbac.js";
import { cleanupUploadedFile, safeDeleteLocalFile, saveUploadedFile } from "@/lib/upload.js";
import { deleteRemoteResource } from "@/lib/cloudinary.js";
import { recordAuditLog } from "@/lib/audit.js";
import { PaymentClaim, PaymentReceiver } from "@/models/index.js";

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid receiver ID.", 400, "INVALID_ID");
    }

    await connectDB();
    const receiver = await PaymentReceiver.findById(id).select("+localQrPath");
    if (!receiver) throw new AppError("Receiver not found.", 404, "NOT_FOUND");

    const contentType = request.headers.get("content-type") || "";
    let body = {};
    let qrFile = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      body = Object.fromEntries(fd.entries());
      if (body.isActive !== undefined) {
        body.isActive = body.isActive === "true" || body.isActive === true;
      }
      const f = fd.get("qrImage");
      if (f && typeof f === "object" && f.size > 0) qrFile = f;
    } else {
      body = await request.json();
    }

    if (body.receiverName !== undefined && String(body.receiverName).trim()) {
      receiver.receiverName = String(body.receiverName).trim();
    }
    if (body.upiId !== undefined && String(body.upiId).trim()) {
      receiver.upiId = String(body.upiId).trim();
    }
    if (body.role && ["OWNER", "WARDEN"].includes(body.role)) {
      receiver.role = body.role;
    }

    if (typeof body.isActive === "boolean") {
      if (body.isActive) {
        await PaymentReceiver.updateMany(
          { role: receiver.role, _id: { $ne: receiver._id }, isActive: true },
          { $set: { isActive: false } }
        );
      }
      receiver.isActive = body.isActive;
    } else if (receiver.isActive && body.role) {
      await PaymentReceiver.updateMany(
        { role: receiver.role, _id: { $ne: receiver._id }, isActive: true },
        { $set: { isActive: false } }
      );
    }

    let oldQrPath = "";
    let oldQrCloudId = "";
    let savedQrMeta = null;
    if (qrFile) {
      const saved = await saveUploadedFile({
        file: qrFile,
        category: "qr",
        monthKey: getMonthKey(),
        allowPdf: false,
      });
      oldQrPath = receiver.localQrPath || "";
      oldQrCloudId = receiver.cloudinaryPublicId || "";
      savedQrMeta = saved;
      receiver.localQrPath = saved.relativePath || "";
      receiver.cloudinaryUrl = saved.cloudinaryUrl || "";
      receiver.cloudinaryPublicId = saved.cloudinaryPublicId || "";
      receiver.qrImageUrl = `/api/files/qr/${receiver._id}?v=${Date.now()}`;
    }

    receiver.updatedBy = actor._id;
    try {
      await receiver.save();
    } catch (err) {
      if (savedQrMeta) await cleanupUploadedFile(savedQrMeta);
      throw err;
    }

    if (oldQrPath) {
      await safeDeleteLocalFile(oldQrPath).catch(() => {});
    }
    if (oldQrCloudId && oldQrCloudId !== (savedQrMeta?.cloudinaryPublicId || "")) {
      await deleteRemoteResource(oldQrCloudId, "image").catch(() => {});
    }

    await recordAuditLog({
      actor,
      action: "PAYMENT_RECEIVER_UPDATED",
      entityType: "PaymentReceiver",
      entityId: receiver._id,
      summary: `Updated ${receiver.role} receiver ${receiver.upiId} (active: ${receiver.isActive})`,
      request,
    });

    const sanitized = receiver.toObject();
    delete sanitized.localQrPath;
    return okResponse({ receiver: sanitized }, "Receiver updated");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid receiver ID.", 400, "INVALID_ID");
    }

    await connectDB();
    const receiver = await PaymentReceiver.findById(id).select("+localQrPath");
    if (!receiver) throw new AppError("Receiver not found.", 404, "NOT_FOUND");

    const linkedClaims = await PaymentClaim.countDocuments({ receiverId: receiver._id });
    if (linkedClaims > 0) {
      throw new AppError(
        `Cannot delete "${receiver.upiId}" because ${linkedClaims} payment claim(s) reference it. Disable it instead to keep your payment history intact.`,
        409,
        "RECEIVER_IN_USE"
      );
    }

    const oldQrPath = receiver.localQrPath || "";
    const oldQrCloudId = receiver.cloudinaryPublicId || "";
    await PaymentReceiver.deleteOne({ _id: receiver._id });
    if (oldQrPath) {
      await safeDeleteLocalFile(oldQrPath).catch(() => {});
    }
    if (oldQrCloudId) {
      await deleteRemoteResource(oldQrCloudId, "image").catch(() => {});
    }

    await recordAuditLog({
      actor,
      action: "PAYMENT_RECEIVER_DELETED",
      entityType: "PaymentReceiver",
      entityId: receiver._id,
      summary: `Deleted unused ${receiver.role} UPI receiver (${receiver.upiId})`,
      request,
    });

    return okResponse({ deletedId: String(receiver._id) }, `Receiver "${receiver.upiId}" deleted`);
  } catch (err) {
    return handleApiError(err);
  }
}
