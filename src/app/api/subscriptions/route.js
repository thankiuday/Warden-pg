import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, requireAuth, requireRole } from "@/lib/rbac.js";
import { generateDueRenewalCycles } from "@/lib/services/renewalService.js";
import { Subscription } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const billingMonth = searchParams.get("billingMonth");
    const buildingId = searchParams.get("buildingId");

    const filter =
      actor.role === "TENANT"
        ? { tenantId: actor._id }
        : buildBuildingScopeFilter(actor, "buildingId", buildingId);
    if (status && status !== "ALL") filter.status = status;
    if (billingMonth && billingMonth !== "ALL") filter.billingMonth = billingMonth;

    const subscriptions = await Subscription.find(filter)
      .populate("tenantId", "name phone email roomNumber bedNumber buildingName")
      .sort({ cycleStart: -1 })
      .limit(200)
      .lean();

    return okResponse({ subscriptions });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * Generate all due renewal billing cycles for active tenants (catch-up safe).
 */
export async function POST(request) {
  try {
    await requireRole(request, ["OWNER"]);
    const { createdCount } = await generateDueRenewalCycles({ now: new Date() });
    return okResponse({ createdCount }, `Generated ${createdCount} renewal billing cycles`);
  } catch (err) {
    return handleApiError(err);
  }
}
