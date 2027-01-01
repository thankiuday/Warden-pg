import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { Announcement } from "@/models/index.js";

export async function PATCH(request, context) {
  try {
    await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    const body = await request.json();

    const ann = await Announcement.findById(id);
    if (!ann) throw new AppError("Announcement not found.", 404, "NOT_FOUND");

    if (typeof body.isPinned === "boolean") ann.isPinned = body.isPinned;
    if (typeof body.isActive === "boolean") ann.isActive = body.isActive;
    if (body.priority) ann.priority = body.priority;
    if (body.title) ann.title = String(body.title).trim();
    if (body.message) ann.message = String(body.message).trim();
    if (body.expiresAt !== undefined) {
      ann.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    }

    await ann.save();
    return okResponse({ announcement: ann }, "Announcement updated");
  } catch (err) {
    return handleApiError(err);
  }
}
