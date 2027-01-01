import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse.js";
import { formatDateDDMMMYYYY } from "@/lib/ist.js";
import { requireRole } from "@/lib/rbac.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { User } from "@/models/index.js";

export const dynamic = "force-dynamic";

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/**
 * Owner-only printable Police Verification sheet for local station submission.
 */
export async function GET(request, context) {
  try {
    await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid tenant ID.", 400, "INVALID_ID");
    }

    const tenant = await User.findById(id).lean();
    if (!tenant || tenant.role !== "TENANT") {
      throw new AppError("Tenant not found.", 404, "NOT_FOUND");
    }

    const settings = await getEffectiveSettingsForBuilding(tenant.currentBuildingId);
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Police Verification — ${esc(tenant.name)}</title>
  <style>
    body { margin:0; padding:24px; font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif; background:#F6F7F9; color:#0F172A; }
    .sheet { max-width:720px; margin:0 auto; background:#fff; border:1px solid #CBD5E1; padding:28px; border-radius:10px; }
    h1 { margin:0 0 4px; font-size:20px; }
    table { width:100%; border-collapse:collapse; margin-top:14px; font-size:14px; }
    td { border:1px solid #CBD5E1; padding:9px 10px; }
    .lbl { width:36%; background:#F8FAFC; font-weight:600; color:#334155; }
    .sig { display:flex; justify-content:space-between; margin-top:44px; font-size:13px; }
    @media print { body { background:#fff; padding:0; } .sheet { border:none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <h1>Tenant Police Verification Form</h1>
    <div style="color:#64748B;font-size:13px;">${esc(settings?.pgName || "Warden PG")} · ${esc([settings?.address, settings?.city].filter(Boolean).join(", "))}</div>
    <table>
      <tr><td class="lbl">Full Name</td><td>${esc(tenant.name)}</td></tr>
      <tr><td class="lbl">Mobile Number</td><td>${esc(tenant.phone)}</td></tr>
      <tr><td class="lbl">Email</td><td>${esc(tenant.email || "—")}</td></tr>
      <tr><td class="lbl">Occupation</td><td>${esc(tenant.occupation || "—")}</td></tr>
      <tr><td class="lbl">Permanent Address</td><td>${esc(tenant.permanentAddress || "—")}</td></tr>
      <tr><td class="lbl">Guardian Name & Phone</td><td>${esc(tenant.guardianName || "—")} · ${esc(tenant.guardianPhone || "—")}</td></tr>
      <tr><td class="lbl">Masked ID Reference</td><td>${esc(tenant.kycIdMasked || "Pending")}</td></tr>
      <tr><td class="lbl">Verification Status</td><td>${esc(tenant.policeVerificationStatus || "PENDING")}</td></tr>
      <tr><td class="lbl">PG Room / Bed</td><td>Room ${esc(tenant.roomNumber || "—")} · Bed ${esc(tenant.bedNumber || "—")}</td></tr>
      <tr><td class="lbl">Date of Joining</td><td>${esc(formatDateDDMMMYYYY(tenant.joiningDate))}</td></tr>
    </table>
    <div class="sig">
      <div>___________________________<br/>Resident Signature</div>
      <div>___________________________<br/>PG Owner Signature & Stamp</div>
    </div>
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
