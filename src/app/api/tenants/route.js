import { after } from "next/server";
import { connectDB } from "@/lib/db.js";
import { getEnv } from "@/lib/env.js";
import { processOutboxBatch } from "@/lib/mailer.js";
import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, requireRole, sanitizeUserForActor } from "@/lib/rbac.js";
import { onboardTenantSchema } from "@/lib/validators.js";
import { onboardTenant } from "@/lib/services/tenantLifecycleService.js";
import { cleanupUploadedFile, saveUploadedFile } from "@/lib/upload.js";
import { getMonthKey } from "@/lib/ist.js";
import { LedgerEntry, MeterReading, Subscription, User } from "@/models/index.js";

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

    const [openSubs, openAcReadings, depEntries] = await Promise.all([
      Subscription.find({
        tenantId: { $in: tenantIds },
        status: { $ne: "CLOSED" },
      }).lean(),
      MeterReading.find({
        status: { $in: ["SENT", "PARTIALLY_PAID"] },
        "allocations.tenantId": { $in: tenantIds },
      })
        .select("allocations status")
        .lean(),
      LedgerEntry.find({
        tenantId: { $in: tenantIds },
        accountBucket: "SECURITY_DEPOSIT",
      })
        .select("tenantId type direction amount")
        .lean(),
    ]);

    const duesByTenant = new Map();
    for (const sub of openSubs) {
      const k = String(sub.tenantId);
      const out = Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0));
      duesByTenant.set(k, (duesByTenant.get(k) || 0) + out);
    }

    const acDuesByTenant = new Map();
    for (const r of openAcReadings) {
      for (const a of r.allocations || []) {
        const st = a.status || "UNPAID";
        if (st === "UNPAID" || st === "PENDING_VERIFICATION") {
          const k = String(a.tenantId);
          acDuesByTenant.set(k, (acDuesByTenant.get(k) || 0) + Number(a.amountPaise || 0));
        }
      }
    }

    const depHeldByTenant = new Map();
    const depHasLedger = new Set();
    for (const e of depEntries) {
      const k = String(e.tenantId);
      depHasLedger.add(k);
      const delta =
        e.type === "DEPOSIT_RECEIPT" && e.direction === "CREDIT"
          ? Number(e.amount || 0)
          : (e.type === "DEPOSIT_REFUND" || e.type === "ADJUSTMENT") && e.direction === "DEBIT"
            ? -Number(e.amount || 0)
            : 0;
      depHeldByTenant.set(k, Math.max(0, (depHeldByTenant.get(k) || 0) + delta));
    }

    const sanitized = tenants.map((t) => {
      const tid = String(t._id);
      return {
        ...sanitizeUserForActor(t, actor),
        outstandingPaise: duesByTenant.get(tid) || 0,
        acOutstandingPaise: acDuesByTenant.get(tid) || 0,
        depositHeldPaise: depHasLedger.has(tid)
          ? depHeldByTenant.get(tid) || 0
          : t.depositStatus === "HELD"
            ? Number(t.securityDeposit || 0)
            : 0,
      };
    });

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
      {
        tenant: sanitizeUserForActor(result.tenant.toObject(), actor),
        subscription: result.subscription,
        stay: result.stay,
      },
      "Tenant onboarded successfully",
      201
    );
  } catch (err) {
    if (kycFileMeta) {
      await cleanupUploadedFile(kycFileMeta);
    }
    return handleApiError(err);
  }
}
