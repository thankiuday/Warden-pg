import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { collectTenantDeposit } from "@/lib/services/depositService.js";
import { collectDepositSchema } from "@/lib/validators.js";

export async function POST(request, { params }) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { tenantId } = await params;
    const raw = await request.json();
    const data = collectDepositSchema.parse(raw);

    const result = await collectTenantDeposit({ actor, tenantId, data, request });
    return okResponse(
      {
        tenantId: String(result.tenant._id),
        depositStatus: result.tenant.depositStatus,
        amountPaise: result.amountPaise,
        netHeldPaise: result.netHeldPaise,
      },
      "Security deposit recorded",
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
