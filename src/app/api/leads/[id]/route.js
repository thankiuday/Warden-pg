import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { parseIstDateString } from "@/lib/ist.js";
import { assertCanAccessBuilding, requireRole } from "@/lib/rbac.js";
import { Lead } from "@/models/index.js";

const patchSchema = z.object({
  status: z.enum(["NEW", "FOLLOW_UP", "VISITED", "CONVERTED", "LOST"]).optional(),
  followUpDate: z.string().optional(),
  notes: z.string().trim().max(400).optional(),
});

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) throw new AppError("Invalid lead ID.", 400, "INVALID_ID");
    const body = await request.json();
    const parsed = patchSchema.parse(body);

    const lead = await Lead.findById(id);
    if (!lead) throw new AppError("Lead not found.", 404, "NOT_FOUND");
    if (lead.buildingId) assertCanAccessBuilding(actor, lead.buildingId);

    if (parsed.status) lead.status = parsed.status;
    if (parsed.followUpDate !== undefined) {
      lead.followUpDate = parsed.followUpDate ? parseIstDateString(parsed.followUpDate) : null;
    }
    if (parsed.notes !== undefined) lead.notes = parsed.notes;
    await lead.save();

    return okResponse({ lead }, "Lead updated");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request, context) {
  try {
    await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) throw new AppError("Invalid lead ID.", 400, "INVALID_ID");
    await Lead.deleteOne({ _id: id });
    return okResponse({ deleted: true }, "Lead removed");
  } catch (err) {
    return handleApiError(err);
  }
}
