import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { verifyDecisionSchema } from "@/lib/validators.js";
import { verifyPaymentClaim } from "@/lib/services/billingService.js";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { id } = await context.params;
    const body = await request.json();
    const { decision, rejectionReason } = verifyDecisionSchema.parse(body);

    const result = await verifyPaymentClaim({
      actor,
      claimId: id,
      decision,
      rejectionReason,
      request,
    });

    return okResponse(
      result,
      decision === "APPROVE"
        ? "Payment approved and ledger entry recorded."
        : "Payment claim rejected."
    );
  } catch (err) {
    return handleApiError(err);
  }
}
