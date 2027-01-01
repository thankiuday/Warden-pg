import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { bulkCreateRooms } from "@/lib/services/buildingService.js";
import { bulkCreateRoomsSchema } from "@/lib/validators.js";

export const dynamic = "force-dynamic";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = bulkCreateRoomsSchema.parse(body);

    const result = await bulkCreateRooms({
      actor,
      buildingId: id,
      data: parsed,
      request,
    });

    const skipMsg = result.skippedRoomNumbers.length
      ? ` (${result.skippedRoomNumbers.length} existing skipped)`
      : "";

    return okResponse(
      result,
      `Created ${result.createdRoomsCount} room(s) and ${result.createdBedsCount} bed(s)${skipMsg}`,
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
