import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { cancelBedReservation } from "@/lib/services/tenantLifecycleService.js";

export async function DELETE(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { bedId } = await context.params;
    const { searchParams } = new URL(request.url);
    const reason = searchParams.get("reason") || "Cancelled by staff";

    const bed = await cancelBedReservation({ actor, bedId, reason, request });
    return okResponse({ bed }, "Reservation cancelled and bed marked vacant");
  } catch (err) {
    return handleApiError(err);
  }
}
