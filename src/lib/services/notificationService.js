import { Notification, User } from "../../models/index.js";

export async function notifyUser({
  userId,
  title,
  message,
  category = "ACCOUNT",
  relatedEntityType = "",
  relatedEntityId = "",
  actionUrl = "",
}) {
  if (!userId) return null;
  try {
    return await Notification.create({
      userId,
      title,
      message,
      category,
      relatedEntityType,
      relatedEntityId: String(relatedEntityId || ""),
      actionUrl,
    });
  } catch (err) {
    console.error("[NOTIFY_USER_ERROR]", err?.message);
    return null;
  }
}

export async function notifyRoles({
  roles = [],
  buildingId = null,
  title,
  message,
  category = "ACCOUNT",
  relatedEntityType = "",
  relatedEntityId = "",
  actionUrl = "",
}) {
  if (!roles.length) return [];
  try {
    const query = { role: { $in: roles }, status: "ACTIVE", isDeleted: { $ne: true } };
    const users = await User.find(query)
      .select("_id role assignedBuildingIds")
      .lean();
    const recipients = users.filter((u) => {
      if (!buildingId || u.role !== "WARDEN") return true;
      const assigned = Array.isArray(u.assignedBuildingIds)
        ? u.assignedBuildingIds.map(String).filter(Boolean)
        : [];
      return assigned.length === 0 || assigned.includes(String(buildingId));
    });
    if (!recipients.length) return [];
    const docs = recipients.map((r) => ({
      userId: r._id,
      title,
      message,
      category,
      relatedEntityType,
      relatedEntityId: String(relatedEntityId || ""),
      actionUrl,
    }));
    return await Notification.insertMany(docs, { ordered: false });
  } catch (err) {
    console.error("[NOTIFY_ROLES_ERROR]", err?.message);
    return [];
  }
}
