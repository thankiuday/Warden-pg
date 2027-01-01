import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { softDeleteAccountSchema } from "@/lib/validators.js";
import { softDeleteAccount } from "@/lib/services/accountDeletionService.js";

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

    const { reason } = softDeleteAccountSchema.parse(body);
    const result = await softDeleteAccount({
      actor,
      targetUserId: id,
      reason,
      request,
    });

    return okResponse(
      result,
      `${result.user.role === "WARDEN" ? "Warden" : "Tenant"} account moved to Deleted Accounts. It will be permanently deleted after 48 hours unless recovered.`
    );
  } catch (err) {
    return handleApiError(err);
  }
}
