import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { permanentDeleteAccountSchema } from "@/lib/validators.js";
import { purgeAccountPermanently } from "@/lib/services/accountDeletionService.js";

export const dynamic = "force-dynamic";

export async function DELETE(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;

    let body = {};
    try {
      const text = await request.text();
      if (text) body = JSON.parse(text);
    } catch {
      body = {};
    }

    permanentDeleteAccountSchema.parse(body);

    const result = await purgeAccountPermanently({
      targetUserId: id,
      actor,
      isAutoPurge: false,
      request,
    });

    if (result.skipped) {
      throw new AppError("Deleted account not found or already purged.", 404, "NOT_FOUND");
    }

    return okResponse(
      result,
      `${result.name} (${result.role}) has been permanently deleted.`
    );
  } catch (err) {
    return handleApiError(err);
  }
}
