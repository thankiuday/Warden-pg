import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { formatDateDDMMMYYYY } from "@/lib/ist.js";
import { assertCanAccessBuilding, requireAuth } from "@/lib/rbac.js";
import { notifyRoles, notifyUser } from "@/lib/services/notificationService.js";
import { LeaveNotice, RoomBed } from "@/models/index.js";

const updateSchema = z.object({
  action: z.enum(["ACKNOWLEDGE", "CANCEL", "WITHDRAW"]),
  staffNote: z.string().trim().max(400).optional().default(""),
});

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireAuth(request);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid leave notice ID.", 400, "INVALID_ID");
    }

    const body = await request.json();
    const { action, staffNote } = updateSchema.parse(body);

    const notice = await LeaveNotice.findById(id);
    if (!notice) throw new AppError("Leave notice not found.", 404, "NOT_FOUND");

    if (action === "WITHDRAW") {
      if (actor.role !== "TENANT" || String(notice.tenantId) !== String(actor._id)) {
        throw new AppError("Only the submitting tenant can withdraw a leave notice.", 403, "FORBIDDEN");
      }
      if (!["PENDING", "ACKNOWLEDGED"].includes(notice.status)) {
        throw new AppError("This leave notice cannot be withdrawn.", 409, "INVALID_STATE");
      }
      notice.status = "WITHDRAWN";
      await notice.save();

      if (notice.bedId) {
        await RoomBed.updateOne(
          { _id: notice.bedId, leaveNoticeId: notice._id },
          { $set: { expectedVacantDate: null, leaveNoticeId: null } }
        );
      }

      await notifyRoles({
        roles: ["OWNER", "WARDEN"],
        buildingId: notice.buildingId,
        title: `Leave Notice Withdrawn — Room ${notice.roomNumber}`,
        message: `${notice.tenantName} withdrew their leave notice for ${formatDateDDMMMYYYY(notice.intendedCheckoutDate)}.`,
        category: "ACCOUNT",
        relatedEntityType: "LeaveNotice",
        relatedEntityId: notice._id,
        actionUrl: "/owner/leave-notices",
      });

      await recordAuditLog({
        actor,
        action: "LEAVE_NOTICE_WITHDRAWN",
        entityType: "LeaveNotice",
        entityId: notice._id,
        summary: `${notice.tenantName} withdrew leave notice`,
        request,
      });

      return okResponse({ notice }, "Leave notice withdrawn");
    }

    // Staff actions: ACKNOWLEDGE / CANCEL
    if (!["OWNER", "WARDEN"].includes(actor.role)) {
      throw new AppError("Only Owner or Warden can review leave notices.", 403, "FORBIDDEN");
    }
    assertCanAccessBuilding(actor, notice.buildingId);

    if (action === "ACKNOWLEDGE") {
      if (notice.status !== "PENDING") {
        throw new AppError("Only pending leave notices can be acknowledged.", 409, "INVALID_STATE");
      }
      notice.status = "ACKNOWLEDGED";
      notice.staffNote = staffNote || notice.staffNote;
      notice.reviewedBy = actor._id;
      notice.reviewedAt = new Date();
      await notice.save();

      await notifyUser({
        userId: notice.tenantId,
        title: "Leave Notice Acknowledged",
        message: `Your leave notice for checkout on ${formatDateDDMMMYYYY(notice.intendedCheckoutDate)} has been acknowledged.${staffNote ? ` Note: ${staffNote}` : ""}`,
        category: "ACCOUNT",
        relatedEntityType: "LeaveNotice",
        relatedEntityId: notice._id,
        actionUrl: "/tenant/leave-notice",
      });
    } else if (action === "CANCEL") {
      if (!["PENDING", "ACKNOWLEDGED"].includes(notice.status)) {
        throw new AppError("This leave notice is already closed.", 409, "INVALID_STATE");
      }
      notice.status = "CANCELLED";
      notice.staffNote = staffNote || notice.staffNote;
      notice.reviewedBy = actor._id;
      notice.reviewedAt = new Date();
      await notice.save();

      if (notice.bedId) {
        await RoomBed.updateOne(
          { _id: notice.bedId, leaveNoticeId: notice._id },
          { $set: { expectedVacantDate: null, leaveNoticeId: null } }
        );
      }

      await notifyUser({
        userId: notice.tenantId,
        title: "Leave Notice Cancelled",
        message: `Your leave notice for ${formatDateDDMMMYYYY(notice.intendedCheckoutDate)} was cancelled by staff.${staffNote ? ` Note: ${staffNote}` : ""}`,
        category: "ACCOUNT",
        relatedEntityType: "LeaveNotice",
        relatedEntityId: notice._id,
        actionUrl: "/tenant/leave-notice",
      });
    }

    await recordAuditLog({
      actor,
      action: `LEAVE_NOTICE_${action}`,
      entityType: "LeaveNotice",
      entityId: notice._id,
      summary: `${actor.name} ${action.toLowerCase()}d leave notice for ${notice.tenantName}`,
      request,
    });

    return okResponse({ notice }, `Leave notice ${action.toLowerCase()}d`);
  } catch (err) {
    return handleApiError(err);
  }
}
