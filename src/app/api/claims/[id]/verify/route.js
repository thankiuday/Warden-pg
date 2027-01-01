import { after } from "next/server";
import { connectDB } from "@/lib/db.js";
import { getEnv } from "@/lib/env.js";
import { processOutboxBatch } from "@/lib/mailer.js";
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

    if (getEnv().isVercel) {
      after(async () => {
        try {
          await connectDB();
          await processOutboxBatch({ limit: 5 });
        } catch (err) {
          console.error("[VERCEL_AFTER_OUTBOX_ERR]", err?.message);
        }
      });
    }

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
