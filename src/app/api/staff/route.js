import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireAuth, requireRole } from "@/lib/rbac.js";
import { recordAuditLog } from "@/lib/audit.js";
import { Building, StaffContact } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const filter =
      actor.role === "TENANT"
        ? {
            visibleToTenants: true,
            status: { $ne: "INACTIVE" },
            ...(actor.currentBuildingId
              ? { $or: [{ buildingId: null }, { buildingId: actor.currentBuildingId }] }
              : {}),
          }
        : {};

    const contacts = await StaffContact.find(filter)
      .sort({ displayOrder: 1, name: 1 })
      .lean();

    return okResponse({ contacts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();

    if (!body.name || !body.role || !body.callNumber) {
      throw new AppError("Name, role, and call number are required.", 400, "VALIDATION_ERROR");
    }

    let buildingId = null;
    let buildingName = "";
    if (body.buildingId) {
      const b = await Building.findById(body.buildingId).select("name").lean();
      if (b) {
        buildingId = b._id;
        buildingName = b.name;
      }
    }

    const contact = await StaffContact.create({
      name: String(body.name).trim(),
      role: body.role,
      buildingId,
      buildingName,
      customTitle: String(body.customTitle || "").trim(),
      callNumber: String(body.callNumber).trim(),
      whatsappNumber: String(body.whatsappNumber || body.callNumber).trim(),
      allowCall: body.allowCall !== false,
      allowWhatsapp: body.allowWhatsapp !== false,
      visibleToTenants: body.visibleToTenants !== false,
      dutyHours: String(body.dutyHours || "9:00 AM - 9:00 PM").trim(),
      status: body.status || "AVAILABLE",
      displayOrder: Number(body.displayOrder || 100),
    });

    await recordAuditLog({
      actor,
      action: "STAFF_CONTACT_CREATED",
      entityType: "StaffContact",
      entityId: contact._id,
      summary: `Added staff contact ${contact.name} (${contact.role})`,
      request,
    });

    return okResponse({ contact }, "Staff contact created", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
