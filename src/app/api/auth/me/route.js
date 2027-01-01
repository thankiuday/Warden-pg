import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth.js";
import { requireAuth, sanitizeUserForActor } from "@/lib/rbac.js";
import { Notification, RoomBed } from "@/models/index.js";

export const dynamic = "force-dynamic";

const CLEAR_COOKIE_ERROR_CODES = new Set([
  "UNAUTHORIZED",
  "SESSION_INVALID",
  "SESSION_REVOKED",
  "ACCOUNT_INACTIVE",
]);

export async function GET(request) {
  try {
    const { user } = await requireAuth(request, { checkCsrf: false });
    const [unreadNotifications, currentBed] = await Promise.all([
      Notification.countDocuments({
        userId: user._id,
        isRead: false,
      }),
      user.currentBedId
        ? RoomBed.findById(user.currentBedId).select("roomType sharingType").lean()
        : Promise.resolve(null),
    ]);

    const sanitized = sanitizeUserForActor(user, user);
    if (currentBed) {
      sanitized.roomType = currentBed.roomType || "NON_AC";
      sanitized.sharingType = currentBed.sharingType || "";
    }

    return okResponse({
      user: sanitized,
      unreadNotifications,
    });
  } catch (err) {
    const res = handleApiError(err);
    if (err?.errorCode && CLEAR_COOKIE_ERROR_CODES.has(err.errorCode)) {
      res.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0));
    }
    return res;
  }
}
