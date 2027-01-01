import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse.js";
import { requireAuth } from "@/lib/rbac.js";
import { formatDateDDMMMYYYY, formatDateTimeIST } from "@/lib/ist.js";
import { formatINR } from "@/lib/money.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { AcBillPaymentClaim } from "@/models/index.js";

export const dynamic = "force-dynamic";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function GET(request, context) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { paymentId } = await context.params;
    if (!mongoose.isValidObjectId(paymentId)) {
      throw new AppError("Invalid AC payment ID.", 400, "INVALID_ID");
    }

    const claim = await AcBillPaymentClaim.findById(paymentId)
      .populate("verifiedBy", "name role")
      .lean();
    if (!claim) {
      throw new AppError("AC payment record not found.", 404, "NOT_FOUND");
    }

    const isPayer = String(claim.payerTenantId) === String(actor._id);
    const isCovered =
      Array.isArray(claim.coveredTenantIds) &&
      claim.coveredTenantIds.some((id) => String(id) === String(actor._id));

    if (actor.role === "TENANT") {
      if (!isPayer && !isCovered) {
        throw new AppError("Access denied to another tenant's AC bill receipt.", 403, "TENANT_ISOLATION");
      }
    } else if (actor.role !== "OWNER") {
      throw new AppError("Only the Owner or covered tenants can view this AC bill receipt.", 403, "FORBIDDEN");
    }

    if (claim.status !== "APPROVED") {
      throw new AppError(
        "AC bill receipt is only available for approved payments.",
        400,
        "RECEIPT_UNAVAILABLE"
      );
    }

    const settings = await getEffectiveSettingsForBuilding(claim.buildingId);
    const { searchParams } = new URL(request.url);
    const isDownload = searchParams.get("download") === "1";

    const safeReceipt = escapeHtml(
      claim.receiptNumber || `ACR-${String(claim._id).slice(-6).toUpperCase()}`
    );
    const safePgName = escapeHtml(settings?.pgName || "Warden PG");
    const safePgAddr = escapeHtml([settings?.address, settings?.city].filter(Boolean).join(", "));
    const safePayer = escapeHtml(claim.payerTenantName || "Resident");
    const safeRoom = escapeHtml(
      [claim.buildingName || "", `Room ${claim.roomNumber || "-"}`].filter(Boolean).join(" · ")
    );
    const safePeriod = escapeHtml(claim.periodLabel || claim.billingMonth || "-");
    const safeAmount = escapeHtml(formatINR(claim.amountPaidPaise, { showZeroDecimals: true }));
    const safeUtr =
      actor.role === "OWNER" || isPayer
        ? escapeHtml(claim.utrNumber || "Verified Screenshot Proof")
        : "Hidden (Paid by roommate)";
    const safeVerifiedAt = escapeHtml(
      claim.verifiedAt ? formatDateTimeIST(claim.verifiedAt) : formatDateDDMMMYYYY(claim.updatedAt)
    );
    const safeVerifiedBy = escapeHtml(
      claim.verifiedBy?.name ? `${claim.verifiedBy.name} (${claim.verifiedBy.role})` : "PG Owner"
    );

    const shareRows = (claim.coveredShares || [])
      .map(
        (s) =>
          `<tr><td>${escapeHtml(s.tenantName)} (Bed ${escapeHtml(s.bedNumber)})</td><td style="text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(formatINR(s.amountPaise, { showZeroDecimals: true }))}</td></tr>`
      )
      .join("");

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AC Bill Receipt ${safeReceipt} — ${safePgName}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px 16px; font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; background: #F6F7F9; color: #0F172A; }
    .sheet { max-width: 680px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px; overflow: hidden; box-shadow: 0 1px 3px rgba(15,23,42,0.06); }
    .header { background: #4F46E5; color: #FFFFFF; padding: 24px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
    .body { padding: 24px; }
    .amount-box { background: #EEF2FF; border: 1px solid #C7D2FE; border-radius: 12px; padding: 16px; text-align: center; margin-bottom: 20px; }
    .amount { font-size: 28px; font-weight: 800; color: #312E81; margin: 4px 0 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    td, th { padding: 10px 8px; border-bottom: 1px solid #E2E8F0; font-size: 14px; text-align: left; }
    .muted { color: #64748B; font-size: 13px; }
    .footer { padding: 16px 24px; background: #F8FAFC; font-size: 12px; color: #64748B; text-align: center; }
    @media print { body { background: #FFFFFF; padding: 0; } .sheet { border: none; box-shadow: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div style="font-size:20px;font-weight:800;">${safePgName}</div>
        ${safePgAddr ? `<div style="font-size:13px;opacity:0.9;margin-top:4px;">${safePgAddr}</div>` : ""}
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;opacity:0.85;">AC Electricity Receipt</div>
        <div style="font-size:15px;font-weight:700;margin-top:2px;">${safeReceipt}</div>
      </div>
    </div>
    <div class="body">
      <div class="amount-box">
        <div class="muted">Total Approved Amount</div>
        <div class="amount">${safeAmount}</div>
      </div>
      <table>
        <tr><td class="muted">Paid By</td><td><strong>${safePayer}</strong></td></tr>
        <tr><td class="muted">Room</td><td>${safeRoom}</td></tr>
        <tr><td class="muted">Billing Period</td><td>${safePeriod}</td></tr>
        <tr><td class="muted">Scope</td><td>${claim.paymentScope === "ALL_ROOMMATES" ? `Roommates (${(claim.coveredShares || []).length} tenants)` : "Single Share"}</td></tr>
        <tr><td class="muted">UTR / Reference</td><td style="font-family:monospace;">${safeUtr}</td></tr>
        <tr><td class="muted">Verified At</td><td>${safeVerifiedAt}</td></tr>
        <tr><td class="muted">Verified By</td><td>${safeVerifiedBy}</td></tr>
      </table>
      ${shareRows ? `<h3 style="font-size:14px;margin:20px 0 6px;">Covered Roommate Shares</h3><table>${shareRows}</table>` : ""}
    </div>
    <div class="footer">System-generated AC electricity payment receipt · Warden PG</div>
  </div>
</body>
</html>`;

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="ac-receipt-${safeReceipt}.html"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline';",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
