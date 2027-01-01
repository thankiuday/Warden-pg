import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, buildTicketScopeFilter, requireAuth } from "@/lib/rbac.js";
import { recordAuditLog } from "@/lib/audit.js";
import { notifyRoles, notifyUser } from "@/lib/services/notificationService.js";
import { Ticket } from "@/models/index.js";

const REOPEN_WINDOW_MS = 48 * 60 * 60 * 1000;

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireAuth(request);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid ticket ID.", 400, "INVALID_ID");
    }
    const body = await request.json();

    // Enforce scope at DB query level so Warden can NEVER fetch or update private Owner tickets
    const ticket = await Ticket.findOne({
      _id: id,
      ...buildTicketScopeFilter(actor),
    });

    if (!ticket) {
      throw new AppError("Ticket not found or access denied.", 404, "NOT_FOUND");
    }
    if (actor.role === "WARDEN") {
      assertCanAccessBuilding(actor, ticket.buildingId);
    }

    if (actor.role === "TENANT") {
      // Tenant actions: reopen within 48h OR escalate to Owner
      if (body.action === "REOPEN") {
        if (ticket.status !== "RESOLVED" || !ticket.resolvedAt) {
          throw new AppError("Only resolved tickets can be reopened.", 400, "INVALID_TRANSITION");
        }
        if (Date.now() - new Date(ticket.resolvedAt).getTime() > REOPEN_WINDOW_MS) {
          throw new AppError(
            "Tickets can only be reopened within 48 hours of resolution. Please raise a new ticket.",
            400,
            "REOPEN_WINDOW_EXPIRED"
          );
        }
        ticket.status = "REOPENED";
        ticket.reopenedAt = new Date();
        ticket.history.push({
          action: "REOPENED",
          byUserId: actor._id,
          byRole: actor.role,
          note: body.note || "Tenant reopened ticket within 48 hours",
        });
        await ticket.save();

        await notifyRoles({
          roles: ticket.isPrivateToOwner ? ["OWNER"] : ["OWNER", "WARDEN"],
          title: `Ticket Reopened: ${ticket.ticketCode}`,
          message: `${actor.name} reopened "${ticket.subject}".`,
          category: "COMPLAINT",
          relatedEntityType: "Ticket",
          relatedEntityId: ticket._id,
        });

        return okResponse({ ticket }, "Ticket reopened");
      }

      if (body.action === "ESCALATE_TO_OWNER") {
        ticket.isPrivateToOwner = true;
        ticket.urgency = "URGENT";
        ticket.history.push({
          action: "ESCALATED_TO_OWNER",
          byUserId: actor._id,
          byRole: actor.role,
          note: body.note || "Escalated confidentially to Owner",
        });
        await ticket.save();

        await notifyRoles({
          roles: ["OWNER"],
          title: `Escalated Ticket: ${ticket.ticketCode}`,
          message: `${actor.name} escalated "${ticket.subject}" directly to Owner.`,
          category: "COMPLAINT",
          relatedEntityType: "Ticket",
          relatedEntityId: ticket._id,
          actionUrl: "/owner/helpdesk",
        });

        return okResponse({ ticket }, "Escalated confidentially to Owner");
      }

      throw new AppError("Unsupported tenant action.", 400, "BAD_REQUEST");
    }

    // OWNER or WARDEN updating ticket
    if (body.status && ["OPEN", "IN_PROGRESS", "RESOLVED"].includes(body.status)) {
      ticket.status = body.status;
      if (body.status === "RESOLVED") {
        ticket.resolvedBy = actor._id;
        ticket.resolvedAt = new Date();
      }
    }
    if (body.staffReply !== undefined) {
      ticket.staffReply = String(body.staffReply).trim().slice(0, 2000);
    }
    if (body.assignedTo !== undefined) {
      if (body.assignedTo === null || body.assignedTo === "") {
        ticket.assignedTo = null;
      } else if (mongoose.isValidObjectId(body.assignedTo)) {
        ticket.assignedTo = body.assignedTo;
      } else {
        throw new AppError("Invalid assigned user ID.", 400, "INVALID_ID");
      }
    }

    ticket.history.push({
      action: `UPDATED_${ticket.status}`,
      byUserId: actor._id,
      byRole: actor.role,
      note: body.staffReply || `Status updated to ${ticket.status}`,
    });

    await ticket.save();

    await notifyUser({
      userId: ticket.tenantId,
      title: `Ticket ${ticket.ticketCode} Updated`,
      message: `Status: ${ticket.status}${ticket.staffReply ? ` — ${ticket.staffReply}` : ""}`,
      category: "COMPLAINT",
      relatedEntityType: "Ticket",
      relatedEntityId: ticket._id,
      actionUrl: "/tenant/helpdesk",
    });

    await recordAuditLog({
      actor,
      action: "TICKET_UPDATED",
      entityType: "Ticket",
      entityId: ticket._id,
      summary: `${actor.role} updated ${ticket.ticketCode} to ${ticket.status}`,
      request,
    });

    return okResponse({ ticket }, "Ticket updated");
  } catch (err) {
    return handleApiError(err);
  }
}
