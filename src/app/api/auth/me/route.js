import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth.js";
import {
  buildBuildingScopeFilter,
  buildTicketScopeFilter,
  requireAuth,
  sanitizeUserForActor,
} from "@/lib/rbac.js";
import { isAssistantConfigured } from "@/lib/assistant/config.js";
import { MeterReading, Notification, PaymentClaim, RoomBed, Ticket } from "@/models/index.js";

export const dynamic = "force-dynamic";

const CLEAR_COOKIE_ERROR_CODES = new Set([
  "UNAUTHORIZED",
  "SESSION_INVALID",
  "SESSION_REVOKED",
  "ACCOUNT_INACTIVE",
]);

async function computeNavBadges(user) {
  const activeTicketStatuses = ["OPEN", "IN_PROGRESS", "REOPENED"];
  if (user.role === "OWNER") {
    const [pendingClaims, openTickets, flaggedMeters] = await Promise.all([
      PaymentClaim.countDocuments({ status: "PENDING" }),
      Ticket.countDocuments({ status: { $in: activeTicketStatuses } }),
      MeterReading.countDocuments({ status: "FLAGGED" }),
    ]);
    return { pendingClaims, openTickets, flaggedMeters };
  }

  if (user.role === "WARDEN") {
    const bScope = buildBuildingScopeFilter(user, "buildingId");
    const [pendingClaims, openTickets] = await Promise.all([
      PaymentClaim.countDocuments({ paidTo: "WARDEN", status: "PENDING", ...bScope }),
      Ticket.countDocuments({
        ...buildTicketScopeFilter(user),
        ...bScope,
        status: { $in: activeTicketStatuses },
      }),
    ]);
    return { pendingClaims, openTickets, flaggedMeters: 0 };
  }

  const openTickets = await Ticket.countDocuments({
    tenantId: user._id,
    status: { $in: activeTicketStatuses },
  });
  return { pendingClaims: 0, openTickets, flaggedMeters: 0 };
}

export async function GET(request) {
  try {
    const { user } = await requireAuth(request, { checkCsrf: false });
    const [unreadNotifications, currentBed, navBadges] = await Promise.all([
      Notification.countDocuments({
        userId: user._id,
        isRead: false,
      }),
      user.currentBedId
        ? RoomBed.findById(user.currentBedId).select("roomType sharingType").lean()
        : Promise.resolve(null),
      computeNavBadges(user),
    ]);

    const sanitized = sanitizeUserForActor(user, user);
    if (currentBed) {
      sanitized.roomType = currentBed.roomType || "NON_AC";
      sanitized.sharingType = currentBed.sharingType || "";
    }

    return okResponse({
      user: sanitized,
      unreadNotifications,
      navBadges,
      features: {
        wardooAiEnabled: user.role === "TENANT" && isAssistantConfigured(),
      },
    });
  } catch (err) {
    const res = handleApiError(err);
    if (err?.errorCode && CLEAR_COOKIE_ERROR_CODES.has(err.errorCode)) {
      res.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0));
    }
    return res;
  }
}
