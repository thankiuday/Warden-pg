import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, requireRole } from "@/lib/rbac.js";
import { recordAuditLog } from "@/lib/audit.js";
import { StaffContact } from "@/models/index.js";

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid staff contact ID.", 400, "INVALID_ID");
    }
    const body = await request.json();

    const contact = await StaffContact.findById(id);
    if (!contact) throw new AppError("Staff contact not found.", 404, "NOT_FOUND");
    if (actor.role === "WARDEN") {
      assertCanAccessBuilding(actor, contact.buildingId);
    }

    if (actor.role === "WARDEN") {
      // Warden can only toggle availability status
      if (body.status) contact.status = body.status;
    } else {
      const allowed = [
        "name",
        "role",
        "customTitle",
        "callNumber",
        "whatsappNumber",
        "allowCall",
        "allowWhatsapp",
        "visibleToTenants",
        "dutyHours",
        "status",
        "displayOrder",
      ];
      for (const k of allowed) {
        if (body[k] !== undefined) contact[k] = body[k];
      }
    }

    await contact.save();

    await recordAuditLog({
      actor,
      action: "STAFF_CONTACT_UPDATED",
      entityType: "StaffContact",
      entityId: contact._id,
      summary: `Updated staff contact ${contact.name} (${contact.status})`,
      request,
    });

    return okResponse({ contact }, "Staff contact updated");
  } catch (err) {
    return handleApiError(err);
  }
}
