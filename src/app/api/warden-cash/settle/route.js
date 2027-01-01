import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { settleWardenCashSchema } from "@/lib/validators.js";
import { settleWardenCash } from "@/lib/services/wardenCashService.js";

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();
    const parsed = settleWardenCashSchema.parse(body);

    const settlement = await settleWardenCash({
      actor,
      amountRupees: parsed.amountRupees,
      referenceNumber: parsed.referenceNumber,
      idempotencyKey: parsed.idempotencyKey,
      wardenId: parsed.wardenId || null,
      note: parsed.note || "",
      request,
    });

    return okResponse({ settlement }, "Warden cash settled successfully", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
