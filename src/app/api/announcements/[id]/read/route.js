import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireAuth } from "@/lib/rbac.js";
import { Announcement } from "@/models/index.js";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireAuth(request);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) throw new AppError("Invalid notice ID.", 400, "INVALID_ID");

    const notice = await Announcement.findByIdAndUpdate(
      id,
      { $addToSet: { readByUserIds: actor._id } },
      { new: true }
    )
      .select("readByUserIds")
      .lean();
    if (!notice) throw new AppError("Notice not found.", 404, "NOT_FOUND");

    return okResponse({ readCount: (notice.readByUserIds || []).length }, "Marked as read");
  } catch (err) {
    return handleApiError(err);
  }
}
