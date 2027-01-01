import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { shiftRoomSchema } from "@/lib/validators.js";
import { shiftTenantRoom } from "@/lib/services/tenantLifecycleService.js";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = shiftRoomSchema.parse(body);

    const result = await shiftTenantRoom({
      actor,
      tenantId: id,
      ...parsed,
      request,
    });

    return okResponse(
      {
        stay: result.stay,
        rentDiffPaise: result.rentDiffPaise,
      },
      `Tenant shifted to Room ${result.targetBed.roomNumber} Bed ${result.targetBed.bedNumber}`
    );
  } catch (err) {
    return handleApiError(err);
  }
}
