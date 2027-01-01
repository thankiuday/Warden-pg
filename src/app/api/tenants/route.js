import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, requireRole, sanitizeUserForActor } from "@/lib/rbac.js";
import { onboardTenantSchema } from "@/lib/validators.js";
import { onboardTenant } from "@/lib/services/tenantLifecycleService.js";
import { saveUploadedFile, safeDeleteLocalFile } from "@/lib/upload.js";
import { getMonthKey } from "@/lib/ist.js";
import { Subscription, User } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "ACTIVE";
    const buildingId = searchParams.get("buildingId") || null;

    const query = {
      role: "TENANT",
      isDeleted: { $ne: true },
      ...buildBuildingScopeFilter(actor, "currentBuildingId", buildingId),
    };
    if (status !== "ALL") query.status = status;

    const tenants = await User.find(query).sort({ roomNumber: 1, name: 1 }).lean();
    const tenantIds = tenants.map((t) => t._id);

    const openSubs = await Subscription.find({
      tenantId: { $in: tenantIds },
      status: { $ne: "CLOSED" },
    }).lean();

    const duesByTenant = new Map();
    for (const sub of openSubs) {
      const k = String(sub.tenantId);
      const out = Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0));
      duesByTenant.set(k, (duesByTenant.get(k) || 0) + out);
    }

    const sanitized = tenants.map((t) => ({
      ...sanitizeUserForActor(t, actor),
      outstandingPaise: duesByTenant.get(String(t._id)) || 0,
    }));

    return okResponse({ tenants: sanitized });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  let kycFileMeta = null;
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const contentType = request.headers.get("content-type") || "";
    let payload;
    let kycFile = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      payload = Object.fromEntries(formData.entries());
      const f = formData.get("kycDocument");
      if (f && typeof f === "object" && f.size > 0) kycFile = f;
    } else {
      payload = await request.json();
    }

    // Validate payload BEFORE saving any uploaded KYC file to disk
    const parsed = onboardTenantSchema.parse(payload);

    if (kycFile) {
      kycFileMeta = await saveUploadedFile({
        file: kycFile,
        category: "kyc",
        monthKey: getMonthKey(),
        allowPdf: true,
        preserveOriginal: true,
      });
    }

    const result = await onboardTenant({
      actor,
      data: parsed,
      kycFileMeta,
      request,
    });

    return okResponse(
      {
        tenant: sanitizeUserForActor(result.tenant.toObject(), actor),
        subscription: result.subscription,
        stay: result.stay,
      },
      "Tenant onboarded successfully",
      201
    );
  } catch (err) {
    if (kycFileMeta?.relativePath) {
      await safeDeleteLocalFile(kycFileMeta.relativePath);
    }
    return handleApiError(err);
  }
}
