import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireAuth, requireRole } from "@/lib/rbac.js";
import { createAnnouncementSchema } from "@/lib/validators.js";
import { recordAuditLog } from "@/lib/audit.js";
import { notifyRoles } from "@/lib/services/notificationService.js";
import { Announcement } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const now = new Date();

    const filter =
      actor.role === "OWNER"
        ? {}
        : {
            isActive: true,
            $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
            ...(actor.role === "TENANT" && actor.currentBuildingId
              ? {
                  $and: [
                    {
                      $or: [
                        { buildingIds: { $exists: false } },
                        { buildingIds: { $size: 0 } },
                        { buildingIds: actor.currentBuildingId },
                      ],
                    },
                  ],
                }
              : {}),
          };

    const announcements = await Announcement.find(filter)
      .populate("createdBy", "name role")
      .sort({ isPinned: -1, createdAt: -1 })
      .limit(50)
      .lean();

    return okResponse({ announcements });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();
    const parsed = createAnnouncementSchema.parse(body);

    const announcement = await Announcement.create({
      title: parsed.title,
      message: parsed.message,
      priority: parsed.priority,
      isPinned: parsed.isPinned,
      isActive: true,
      buildingIds: Array.isArray(body.buildingIds) ? body.buildingIds.filter(Boolean) : [],
      createdBy: actor._id,
      expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null,
    });

    await notifyRoles({
      roles: ["TENANT", "WARDEN"],
      title: `${parsed.priority === "URGENT" ? "[URGENT] " : ""}${parsed.title}`,
      message: parsed.message.slice(0, 220),
      category: "ANNOUNCEMENT",
      relatedEntityType: "Announcement",
      relatedEntityId: announcement._id,
      actionUrl: "/tenant",
    });

    await recordAuditLog({
      actor,
      action: "ANNOUNCEMENT_PUBLISHED",
      entityType: "Announcement",
      entityId: announcement._id,
      summary: `Published announcement: ${announcement.title} (${announcement.priority})`,
      request,
    });

    return okResponse({ announcement }, "Announcement published", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
