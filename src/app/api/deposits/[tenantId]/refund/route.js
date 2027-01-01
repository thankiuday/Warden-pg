import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { refundTenantDeposit } from "@/lib/services/depositService.js";
import { refundDepositSchema } from "@/lib/validators.js";

export async function POST(request, { params }) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { tenantId } = await params;
    const raw = await request.json();
    const data = refundDepositSchema.parse(raw);

    const result = await refundTenantDeposit({ actor, tenantId, data, request });
    return okResponse(
      {
        tenantId: String(result.tenant._id),
        depositStatus: result.tenant.depositStatus,
        amountPaise: result.amountPaise,
        refundMode: result.refundMode,
        refundUtr: result.refundUtr,
        paidAt: result.paidAt,
      },
      "Deposit refund marked paid"
    );
  } catch (err) {
    return handleApiError(err);
  }
}
