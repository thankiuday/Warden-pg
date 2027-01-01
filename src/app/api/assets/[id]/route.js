import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { addIstDays } from "@/lib/ist.js";
import { assertCanAccessBuilding, requireRole } from "@/lib/rbac.js";
import { AssetMaintenance } from "@/models/index.js";

const patchAssetSchema = z.object({
  markServiced: z.boolean().optional(),
  notes: z.string().trim().max(300).optional(),
});

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) throw new AppError("Invalid asset ID.", 400, "INVALID_ID");

    const body = await request.json();
    const parsed = patchAssetSchema.parse(body);

    const asset = await AssetMaintenance.findById(id);
    if (!asset) throw new AppError("Asset schedule not found.", 404, "NOT_FOUND");
    if (asset.buildingId) assertCanAccessBuilding(actor, asset.buildingId);

    if (parsed.markServiced) {
      const now = new Date();
      asset.lastServicedAt = now;
      asset.nextDueAt = addIstDays(now, Number(asset.intervalDays || 90));
    }
    if (parsed.notes !== undefined) asset.notes = parsed.notes;
    await asset.save();

    return okResponse({ asset }, parsed.markServiced ? "Marked serviced & next due date updated" : "Asset updated");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request, context) {
  try {
    await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) throw new AppError("Invalid asset ID.", 400, "INVALID_ID");
    await AssetMaintenance.deleteOne({ _id: id });
    return okResponse({ deleted: true }, "Asset schedule removed");
  } catch (err) {
    return handleApiError(err);
  }
}
