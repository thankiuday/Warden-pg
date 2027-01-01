import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { listDeletedAccounts } from "@/lib/services/accountDeletionService.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    await requireRole(request, ["OWNER"]);
    const { searchParams } = new URL(request.url);
    const rawRole = String(searchParams.get("role") || "ALL").toUpperCase();
    const role = rawRole === "TENANT" || rawRole === "WARDEN" ? rawRole : "ALL";
    const search = searchParams.get("search") || "";

    const data = await listDeletedAccounts({ role, search });
    return okResponse(data);
  } catch (err) {
    return handleApiError(err);
  }
}
