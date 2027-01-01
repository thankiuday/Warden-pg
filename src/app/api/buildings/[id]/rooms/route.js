import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { createRoomWithBeds } from "@/lib/services/buildingService.js";
import { createRoomWithBedsSchema } from "@/lib/validators.js";

export const dynamic = "force-dynamic";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = createRoomWithBedsSchema.parse(body);

    const result = await createRoomWithBeds({
      actor,
      buildingId: id,
      data: parsed,
      request,
    });

    return okResponse(
      result,
      `Room ${result.room.roomNumber} created with ${result.beds.length} bed(s)`,
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
