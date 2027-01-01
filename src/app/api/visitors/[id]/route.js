import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, requireRole } from "@/lib/rbac.js";
import { VisitorLog } from "@/models/index.js";

const patchSchema = z.object({
  status: z.enum(["OPEN", "CLOSED", "APPROVED", "REJECTED"]),
});

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) throw new AppError("Invalid log ID.", 400, "INVALID_ID");
    const { status } = patchSchema.parse(await request.json());

    const log = await VisitorLog.findById(id);
    if (!log) throw new AppError("Log entry not found.", 404, "NOT_FOUND");
    if (log.buildingId) assertCanAccessBuilding(actor, log.buildingId);

    log.status = status;
    if (status === "CLOSED") log.exitAt = new Date();
    await log.save();

    return okResponse({ log }, "Entry updated");
  } catch (err) {
    return handleApiError(err);
  }
}
