import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { formatDateDDMMMYYYY, formatDateTimeIST } from "@/lib/ist.js";
import { formatINR } from "@/lib/money.js";
import { assertCanAccessBuilding, requireAuth } from "@/lib/rbac.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { User } from "@/models/index.js";

export const dynamic = "force-dynamic";

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export async function GET(request, context) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid tenant ID.", 400, "INVALID_ID");
    }

    const tenant = await User.findById(id).lean();
    if (!tenant || tenant.role !== "TENANT") {
      throw new AppError("Tenant not found.", 404, "NOT_FOUND");
    }

    if (actor.role === "TENANT" && String(actor._id) !== String(tenant._id)) {
      throw new AppError("Access denied.", 403, "TENANT_ISOLATION");
    } else if (actor.role === "WARDEN") {
      assertCanAccessBuilding(actor, tenant.currentBuildingId);
    }

    const settings = await getEffectiveSettingsForBuilding(tenant.currentBuildingId);
    const rules = Array.isArray(settings?.houseRules) ? settings.houseRules : [];
    const rulesHtml = rules.length
      ? `<ol>${rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ol>`
      : `<p>Standard PG discipline, cleanliness, quiet hours, and timely rent payment apply.</p>`;

    const acceptedLine = tenant.agreementAcceptedAt
      ? `<div style="margin-top:16px;padding:12px;border-radius:10px;background:#ECFDF5;color:#065F46;font-size:13px;"><strong>Digitally Accepted</strong> by ${esc(tenant.name)} on ${esc(formatDateTimeIST(tenant.agreementAcceptedAt))}</div>`
      : `<div style="margin-top:16px;padding:12px;border-radius:10px;background:#FFFBEB;color:#92400E;font-size:13px;">Pending digital acceptance by resident.</div>`;

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PG Residency Agreement — ${esc(tenant.name)}</title>
  <style>
    body { margin:0; padding:24px 16px; font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif; background:#F6F7F9; color:#0F172A; }
    .sheet { max-width:740px; margin:0 auto; background:#fff; border:1px solid #E2E8F0; border-radius:14px; padding:28px; }
    h1 { margin:0 0 4px; font-size:22px; }
    h2 { font-size:15px; margin:20px 0 8px; border-bottom:1px solid #E2E8F0; padding-bottom:4px; }
    table { width:100%; border-collapse:collapse; font-size:14px; }
    td { padding:7px 6px; border-bottom:1px solid #F1F5F9; }
    .muted { color:#64748B; width:38%; }
    @media print { body { background:#fff; padding:0; } .sheet { border:none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <h1>${esc(settings?.pgName || "Warden PG")} — Residency Agreement</h1>
    <p style="margin:0 0 18px;color:#64748B;font-size:13px;">${esc([settings?.address, settings?.city].filter(Boolean).join(", "))}</p>
    <h2>1. Resident & Room Details</h2>
    <table>
      <tr><td class="muted">Resident Name</td><td><strong>${esc(tenant.name)}</strong></td></tr>
      <tr><td class="muted">Mobile</td><td>${esc(tenant.phone)}</td></tr>
      <tr><td class="muted">Room / Bed</td><td>Room ${esc(tenant.roomNumber || "-")} · Bed ${esc(tenant.bedNumber || "-")}</td></tr>
      <tr><td class="muted">Joining Date</td><td>${esc(formatDateDDMMMYYYY(tenant.joiningDate))}</td></tr>
      <tr><td class="muted">Monthly Rent</td><td><strong>${esc(formatINR(tenant.monthlyRent || 0))}</strong></td></tr>
      <tr><td class="muted">Security Deposit</td><td><strong>${esc(formatINR(tenant.securityDeposit || 0))}</strong>${tenant.depositTerms ? ` (${esc(tenant.depositTerms)})` : ""}</td></tr>
      <tr><td class="muted">Notice Period</td><td>${esc(settings?.noticePeriodDays ?? 30)} days prior to vacating</td></tr>
    </table>
    <h2>2. House Rules & Terms</h2>
    <div style="font-size:14px;line-height:1.6;">${rulesHtml}</div>
    ${acceptedLine}
  </div>
</body>
</html>`;

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline';",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request, context) {
  try {
    const { user: actor } = await requireAuth(request);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id) || actor.role !== "TENANT" || String(actor._id) !== String(id)) {
      throw new AppError("Only the resident can accept their own agreement.", 403, "FORBIDDEN");
    }

    const now = new Date();
    await User.updateOne({ _id: actor._id }, { $set: { agreementAcceptedAt: now } });

    await recordAuditLog({
      actor,
      action: "AGREEMENT_ACCEPTED",
      entityType: "User",
      entityId: actor._id,
      summary: `${actor.name} digitally accepted PG residency agreement`,
      request,
    });

    return okResponse({ acceptedAt: now }, "Residency agreement accepted");
  } catch (err) {
    return handleApiError(err);
  }
}
