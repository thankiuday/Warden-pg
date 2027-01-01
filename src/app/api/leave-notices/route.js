import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { diffIstDaysInclusive, formatDateDDMMMYYYY, getIstCalendarParts, istDateToUtcStart, parseIstDateString } from "@/lib/ist.js";
import { buildBuildingScopeFilter, requireAuth, requireRole } from "@/lib/rbac.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { notifyRoles } from "@/lib/services/notificationService.js";
import { LeaveNotice, RoomBed } from "@/models/index.js";

export const dynamic = "force-dynamic";

const createLeaveNoticeSchema = z.object({
  intendedCheckoutDate: z.string().min(8, "Select an intended checkout date"),
  reason: z.string().trim().max(400).optional().default(""),
});

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "ALL";
    const buildingId = searchParams.get("buildingId") || null;

    if (actor.role === "TENANT") {
      const settings = await getEffectiveSettingsForBuilding(actor.currentBuildingId);
      const notices = await LeaveNotice.find({ tenantId: actor._id })
        .populate("reviewedBy", "name role")
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();
      return okResponse({
        notices,
        noticePeriodDays: Number(settings?.noticePeriodDays ?? 30),
      });
    }

    const filter = {
      ...buildBuildingScopeFilter(actor, "buildingId", buildingId),
      ...(status !== "ALL" ? { status } : {}),
    };
    const notices = await LeaveNotice.find(filter)
      .populate("reviewedBy", "name role")
      .sort({ status: 1, intendedCheckoutDate: 1 })
      .limit(100)
      .lean();

    return okResponse({
      notices,
      pendingCount: notices.filter((n) => n.status === "PENDING").length,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["TENANT"]);
    const body = await request.json();
    const parsed = createLeaveNoticeSchema.parse(body);

    const existingActive = await LeaveNotice.findOne({
      tenantId: actor._id,
      status: { $in: ["PENDING", "ACKNOWLEDGED"] },
    }).lean();
    if (existingActive) {
      throw new AppError(
        "You already have an active leave notice. Withdraw it first if you need to change dates.",
        409,
        "ACTIVE_LEAVE_NOTICE_EXISTS"
      );
    }

    const now = new Date();
    const pNow = getIstCalendarParts(now);
    const todayStart = istDateToUtcStart(pNow.year, pNow.month, pNow.day);
    const checkoutUtc = parseIstDateString(parsed.intendedCheckoutDate);

    if (checkoutUtc < todayStart) {
      throw new AppError(
        "Intended checkout date cannot be in the past.",
        400,
        "INVALID_DATE"
      );
    }

    const settings = await getEffectiveSettingsForBuilding(actor.currentBuildingId);
    const requiredNoticeDays = Number(settings?.noticePeriodDays ?? 30);
    const noticeDaysGiven = Math.max(0, diffIstDaysInclusive(todayStart, checkoutUtc) - 1);
    const isShortNotice = noticeDaysGiven < requiredNoticeDays;
    const shortNoticeDays = isShortNotice ? requiredNoticeDays - noticeDaysGiven : 0;

    const notice = await LeaveNotice.create({
      tenantId: actor._id,
      tenantName: actor.name,
      tenantPhone: actor.phone || "",
      buildingId: actor.currentBuildingId || null,
      buildingName: actor.buildingName || settings?.pgName || "",
      roomId: actor.currentRoomId || null,
      bedId: actor.currentBedId || null,
      roomNumber: actor.roomNumber || "-",
      bedNumber: actor.bedNumber || "-",
      noticeSubmittedAt: now,
      intendedCheckoutDate: checkoutUtc,
      requiredNoticeDays,
      noticeDaysGiven,
      isShortNotice,
      shortNoticeDays,
      reason: parsed.reason,
      status: "PENDING",
    });

    // Mark the tenant's bed with expectedVacantDate (does NOT vacate the bed yet!)
    if (actor.currentBedId) {
      await RoomBed.updateOne(
        { _id: actor.currentBedId, currentTenantId: actor._id },
        { $set: { expectedVacantDate: checkoutUtc, leaveNoticeId: notice._id } }
      );
    }

    await notifyRoles({
      roles: ["OWNER", "WARDEN"],
      buildingId: actor.currentBuildingId,
      title: `Leave Notice — Room ${actor.roomNumber}/${actor.bedNumber}`,
      message: `${actor.name} gave notice to vacate on ${formatDateDDMMMYYYY(checkoutUtc)} (${noticeDaysGiven} days notice${isShortNotice ? ` — ${shortNoticeDays} days short` : ""}).`,
      category: "ACCOUNT",
      relatedEntityType: "LeaveNotice",
      relatedEntityId: notice._id,
      actionUrl: "/owner/leave-notices",
    });

    await recordAuditLog({
      actor,
      action: "LEAVE_NOTICE_SUBMITTED",
      entityType: "LeaveNotice",
      entityId: notice._id,
      summary: `${actor.name} submitted leave notice for ${formatDateDDMMMYYYY(checkoutUtc)} (${isShortNotice ? "short notice" : "full notice"})`,
      request,
    });

    return okResponse(
      { notice },
      isShortNotice
        ? `Leave notice submitted (${shortNoticeDays} days shorter than the ${requiredNoticeDays}-day policy).`
        : "Leave notice submitted. Owner and Warden have been notified.",
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
