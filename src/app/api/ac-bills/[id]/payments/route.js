import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { submitAcBillPaymentClaim } from "@/lib/services/acElectricityService.js";
import { createAcBillPaymentSchema } from "@/lib/validators.js";

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["TENANT"]);
    const { id } = await context.params;
    const contentType = request.headers.get("content-type") || "";
    let payload;
    let file = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      payload = Object.fromEntries(fd.entries());
      const f = fd.get("screenshot");
      if (f && typeof f === "object" && f.size > 0) {
        file = f;
      }
    } else {
      payload = await request.json();
    }

    const parsed = createAcBillPaymentSchema.parse(payload);
    const claim = await submitAcBillPaymentClaim({
      actor,
      meterReadingId: id,
      data: parsed,
      file,
      request,
    });

    return okResponse(
      { claim },
      parsed.paymentScope === "ALL_ROOMMATES"
        ? "AC bill payment proof submitted for all unpaid roommates. Waiting for Owner approval."
        : "AC bill payment proof submitted. Waiting for Owner approval.",
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
