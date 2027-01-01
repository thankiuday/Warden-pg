import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { restoreDeletedAccount } from "@/lib/services/accountDeletionService.js";

export const dynamic = "force-dynamic";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;

    const result = await restoreDeletedAccount({
      actor,
      targetUserId: id,
      request,
    });

    const msg = result.bedConflict
      ? `${result.user.name} recovered as ${result.user.status}. Their previous bed is unavailable — please assign a new bed.`
      : result.bedReattached && result.restoredBed
        ? `${result.user.name} recovered and re-attached to Room ${result.restoredBed.roomNumber} Bed ${result.restoredBed.bedNumber}.`
        : `${result.user.name} recovered successfully.`;

    return okResponse(result, msg);
  } catch (err) {
    return handleApiError(err);
  }
}
