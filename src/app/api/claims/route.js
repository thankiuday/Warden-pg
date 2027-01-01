import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, buildClaimScopeFilter, requireAuth, requireRole } from "@/lib/rbac.js";
import { createClaimSchema } from "@/lib/validators.js";
import { submitPaymentClaim } from "@/lib/services/billingService.js";
import { PaymentClaim } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const buildingId = searchParams.get("buildingId") || null;

    const filter = {
      ...buildClaimScopeFilter(actor),
      ...(actor.role !== "TENANT" ? buildBuildingScopeFilter(actor, "buildingId", buildingId) : {}),
    };
    if (status && status !== "ALL") {
      filter.status = status;
    }

    const claims = await PaymentClaim.find(filter)
      .select("+localFilePath")
      .populate("verifiedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const mapped = claims.map((c) => ({
      ...c,
      hasProofFile: Boolean(c.localFilePath || c.cloudinaryUrl),
      proofUrl: c.localFilePath || c.cloudinaryUrl ? `/api/files/claims/${c._id}` : "",
      localFilePath: undefined,
    }));

    return okResponse({ claims: mapped });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["TENANT"]);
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

    const parsed = createClaimSchema.parse(payload);
    const claim = await submitPaymentClaim({
      actor,
      data: parsed,
      file,
      request,
    });

    return okResponse(
      { claim },
      "Payment proof submitted for verification. Rent dues update once verified.",
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
