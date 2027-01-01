import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { calculateWardenCashPosition } from "@/lib/services/wardenCashService.js";
import { WardenSettlement } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const scopedWardenId = actor.role === "WARDEN" ? actor._id : null;
    const settlementFilter = scopedWardenId ? { wardenId: scopedWardenId } : {};

    const [position, settlements] = await Promise.all([
      calculateWardenCashPosition({ wardenId: scopedWardenId }),
      WardenSettlement.find(settlementFilter)
        .populate("settledBy", "name")
        .sort({ settledAt: -1 })
        .limit(50)
        .lean(),
    ]);

    return okResponse({ position, settlements });
  } catch (err) {
    return handleApiError(err);
  }
}
