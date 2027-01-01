import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { checkoutTenantSchema } from "@/lib/validators.js";
import { checkoutTenant } from "@/lib/services/tenantLifecycleService.js";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = checkoutTenantSchema.parse(body);

    const result = await checkoutTenant({
      actor,
      tenantId: id,
      data: parsed,
      request,
    });

    return okResponse({ settlement: result.settlement }, "Checkout and settlement finalized");
  } catch (err) {
    return handleApiError(err);
  }
}
