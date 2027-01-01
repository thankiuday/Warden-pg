import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireAuth } from "@/lib/rbac.js";
import { Notification } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");
    const unreadOnly = searchParams.get("unreadOnly") === "true";

    const filter = { userId: actor._id };
    if (category && category !== "ALL") filter.category = category;
    if (unreadOnly) filter.isRead = false;

    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(100).lean(),
      Notification.countDocuments({ userId: actor._id, isRead: false }),
    ]);

    return okResponse({ notifications, unreadCount });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request) {
  try {
    const { user: actor } = await requireAuth(request);
    const body = await request.json();
    const { notificationId, markAll = false } = body || {};

    if (markAll === true) {
      await Notification.updateMany(
        { userId: actor._id, isRead: false },
        { $set: { isRead: true, readAt: new Date() } }
      );
      return okResponse(null, "All notifications marked read");
    }

    if (notificationId) {
      if (!mongoose.isValidObjectId(notificationId)) {
        throw new AppError("Invalid notification ID.", 400, "INVALID_ID");
      }
      await Notification.updateOne(
        { _id: notificationId, userId: actor._id },
        { $set: { isRead: true, readAt: new Date() } }
      );
    }

    return okResponse(null, "Notification updated");
  } catch (err) {
    return handleApiError(err);
  }
}
