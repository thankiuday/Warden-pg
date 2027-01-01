import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { AuditLog } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    await requireRole(request, ["OWNER"]);
    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action");
    const rawLimit = Number(searchParams.get("limit"));
    const limit = Number.isFinite(rawLimit)
      ? Math.min(200, Math.max(10, Math.trunc(rawLimit)))
      : 100;

    const filter = {};
    if (action && action !== "ALL") filter.action = action;

    const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    return okResponse({ logs });
  } catch (err) {
    return handleApiError(err);
  }
}
