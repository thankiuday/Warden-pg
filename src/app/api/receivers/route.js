import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireAuth, requireRole } from "@/lib/rbac.js";
import { cleanupUploadedFile, saveUploadedFile } from "@/lib/upload.js";
import { getMonthKey } from "@/lib/ist.js";
import { recordAuditLog } from "@/lib/audit.js";
import { PaymentReceiver } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const filter = actor.role === "OWNER" ? {} : { isActive: true };
    const receivers = await PaymentReceiver.find(filter).sort({ role: 1, createdAt: -1 }).lean();
    return okResponse({ receivers });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const contentType = request.headers.get("content-type") || "";

    let role;
    let receiverName;
    let upiId;
    let isActive = true;
    let qrFile = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      role = fd.get("role");
      receiverName = fd.get("receiverName");
      upiId = fd.get("upiId");
      isActive = fd.get("isActive") !== "false";
      const f = fd.get("qrImage");
      if (f && typeof f === "object" && f.size > 0) qrFile = f;
    } else {
      const body = await request.json();
      role = body.role;
      receiverName = body.receiverName;
      upiId = body.upiId;
      isActive = body.isActive !== false;
    }

    if (!["OWNER", "WARDEN"].includes(role) || !receiverName || !upiId) {
      throw new AppError("Role, receiver name, and UPI ID are required.", 400, "VALIDATION_ERROR");
    }

    let saved = null;
    if (qrFile) {
      saved = await saveUploadedFile({
        file: qrFile,
        category: "qr",
        monthKey: getMonthKey(),
        allowPdf: false,
      });
    }

    // Deactivate previous active receiver for the same role if creating active one
    if (isActive) {
      await PaymentReceiver.updateMany({ role, isActive: true }, { $set: { isActive: false } });
    }

    let receiver;
    try {
      receiver = await PaymentReceiver.create({
        role,
        receiverName: String(receiverName).trim(),
        upiId: String(upiId).trim(),
        localQrPath: saved?.relativePath || "",
        cloudinaryUrl: saved?.cloudinaryUrl || "",
        cloudinaryPublicId: saved?.cloudinaryPublicId || "",
        isActive,
        updatedBy: actor._id,
      });
    } catch (err) {
      if (saved) await cleanupUploadedFile(saved);
      throw err;
    }

    if (saved) {
      receiver.qrImageUrl = `/api/files/qr/${receiver._id}`;
      await receiver.save();
    }

    await recordAuditLog({
      actor,
      action: "PAYMENT_RECEIVER_CREATED",
      entityType: "PaymentReceiver",
      entityId: receiver._id,
      summary: `Configured ${role} UPI receiver (${receiver.upiId})`,
      request,
    });

    return okResponse({ receiver }, "Payment receiver saved", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
