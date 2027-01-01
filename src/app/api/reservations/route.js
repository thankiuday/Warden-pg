import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { reserveBedSchema } from "@/lib/validators.js";
import { reserveBed } from "@/lib/services/tenantLifecycleService.js";

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const body = await request.json();
    const parsed = reserveBedSchema.parse(body);

    const bed = await reserveBed({
      actor,
      ...parsed,
      request,
    });

    return okResponse({ bed }, "Bed reserved successfully", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
