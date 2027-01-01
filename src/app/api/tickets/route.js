import crypto from "crypto";
import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, buildTicketScopeFilter, requireAuth, requireRole } from "@/lib/rbac.js";
import { createTicketSchema } from "@/lib/validators.js";
import { getIstCalendarParts, getMonthKey } from "@/lib/ist.js";
import { cleanupUploadedFile, saveUploadedFile } from "@/lib/upload.js";
import { recordAuditLog } from "@/lib/audit.js";
import { notifyRoles } from "@/lib/services/notificationService.js";
import { Ticket } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    // Strict DB-level confidentiality + building scope filter
    const requestedBuildingId = searchParams.get("buildingId") || null;
    const filter = {
      ...buildTicketScopeFilter(actor),
      ...(actor.role !== "TENANT"
        ? buildBuildingScopeFilter(actor, "buildingId", requestedBuildingId)
        : {}),
    };
    if (status && status !== "ALL") filter.status = status;

    const tickets = await Ticket.find(filter)
      .select("+localImagePath")
      .populate("assignedTo", "name role")
      .populate("resolvedBy", "name role")
      .sort({ urgency: -1, createdAt: -1 })
      .limit(200)
      .lean();

    const mapped = tickets.map((t) => ({
      ...t,
      hasImage: Boolean(t.localImagePath || t.cloudinaryUrl),
      imageUrl: t.localImagePath || t.cloudinaryUrl ? `/api/files/tickets/${t._id}` : "",
      localImagePath: undefined,
    }));

    return okResponse({ tickets: mapped });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["TENANT"]);
    const contentType = request.headers.get("content-type") || "";
    let payload;
    let file = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      payload = Object.fromEntries(fd.entries());
      const f = fd.get("image");
      if (f && typeof f === "object" && f.size > 0) file = f;
    } else {
      payload = await request.json();
    }

    const parsed = createTicketSchema.parse(payload);
    const monthKey = getMonthKey();
    const isPrivateToOwner = parsed.category === "DIRECT_OWNER";

    let saved = null;
    if (file) {
      saved = await saveUploadedFile({
        file,
        category: "ticket",
        monthKey,
        allowPdf: false,
      });
    }

    const dateTag = getIstCalendarParts().dateKey.replace(/-/g, "").slice(2, 6);
    const ticketCode = `TKT-${dateTag}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    try {
      const ticket = await Ticket.create({
        ticketCode,
        tenantId: actor._id,
        tenantName: actor.name,
        buildingId: actor.currentBuildingId || null,
        buildingName: actor.buildingName || "",
        roomNumber: actor.roomNumber || "",
        bedNumber: actor.bedNumber || "",
        monthKey,
        category: parsed.category,
        isPrivateToOwner,
        urgency: parsed.urgency,
        subject: parsed.subject,
        description: parsed.description,
        localImagePath: saved?.relativePath || "",
        cloudinaryUrl: saved?.cloudinaryUrl || "",
        cloudinaryPublicId: saved?.cloudinaryPublicId || "",
        status: "OPEN",
        history: [
          {
            action: "CREATED",
            byUserId: actor._id,
            byRole: actor.role,
            note: isPrivateToOwner ? "Confidential ticket to Owner" : "Ticket raised",
          },
        ],
      });

      const notifyTargetRoles = isPrivateToOwner ? ["OWNER"] : ["OWNER", "WARDEN"];
      await notifyRoles({
        roles: notifyTargetRoles,
        title: isPrivateToOwner ? "Private Escalation to Owner" : `New ${parsed.urgency} Ticket`,
        message: `${ticket.ticketCode}: ${parsed.subject} — ${actor.name} (Room ${actor.roomNumber || "-"})`,
        category: "COMPLAINT",
        relatedEntityType: "Ticket",
        relatedEntityId: ticket._id,
        actionUrl: isPrivateToOwner ? "/owner/helpdesk" : "/warden/complaints",
      });

      await recordAuditLog({
        actor,
        action: "TICKET_CREATED",
        entityType: "Ticket",
        entityId: ticket._id,
        summary: `Created ${ticket.ticketCode} (${parsed.category}, private: ${isPrivateToOwner})`,
        request,
      });

      return okResponse({ ticket }, "Complaint raised successfully", 201);
    } catch (err) {
      if (saved) await cleanupUploadedFile(saved);
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
