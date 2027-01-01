import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { connectDB } from "@/lib/db.js";
import { requireRole } from "@/lib/rbac.js";
import { NotificationOutbox } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    await requireRole(request, ["OWNER"]);
    const { searchParams } = new URL(request.url);
    const status = String(searchParams.get("status") || "ALL").toUpperCase();

    await connectDB();

    const filter = {};
    if (status && status !== "ALL") {
      filter.status = status;
    }

    const [logs, countsAgg] = await Promise.all([
      NotificationOutbox.find(filter)
        .populate("recipientUserId", "name role roomNumber bedNumber")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      NotificationOutbox.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
    ]);

    const summary = { total: 0, SENT: 0, PENDING: 0, FAILED: 0, DEAD: 0 };
    for (const c of countsAgg) {
      summary.total += c.count;
      if (c._id in summary) summary[c._id] = c.count;
    }

    return okResponse({
      logs: logs.map((l) => ({
        _id: String(l._id),
        recipientEmail: l.recipientEmail,
        recipientName: l.recipientUserId?.name || l.payload?.tenantName || "",
        roomNumber: l.recipientUserId?.roomNumber || l.payload?.roomNumber || "",
        template: l.template,
        subject: l.subject,
        status: l.status,
        retryCount: l.retryCount || 0,
        lastError: l.lastError || "",
        createdAt: l.createdAt,
        sentAt: l.sentAt,
      })),
      summary,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
