import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { verifyAcBillPaymentClaim } from "@/lib/services/acElectricityService.js";
import { verifyDecisionSchema } from "@/lib/validators.js";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { paymentId } = await context.params;
    const body = await request.json();
    const { decision, rejectionReason } = verifyDecisionSchema.parse(body);

    const result = await verifyAcBillPaymentClaim({
      actor,
      paymentId,
      decision,
      rejectionReason,
      request,
    });

    return okResponse(
      result,
      decision === "APPROVE"
        ? "AC bill payment approved and recorded in ledger."
        : "AC bill payment rejected and roommate shares unlocked."
    );
  } catch (err) {
    return handleApiError(err);
  }
}
