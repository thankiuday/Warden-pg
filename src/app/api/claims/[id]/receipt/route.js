import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, requireAuth } from "@/lib/rbac.js";
import { formatDateDDMMMYYYY, formatDateTimeIST } from "@/lib/ist.js";
import { formatINR } from "@/lib/money.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { PaymentClaim } from "@/models/index.js";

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
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid payment claim ID.", 400, "INVALID_ID");
    }

    const claim = await PaymentClaim.findById(id)
      .populate("verifiedBy", "name role")
      .lean();
    if (!claim) {
      throw new AppError("Payment claim not found.", 404, "NOT_FOUND");
    }

    // Strict server-side authorization
    if (actor.role === "TENANT") {
      if (String(claim.tenantId) !== String(actor._id)) {
        throw new AppError("Access denied to another tenant's receipt.", 403, "TENANT_ISOLATION");
      }
    } else if (actor.role === "WARDEN") {
      if (claim.paidTo !== "WARDEN") {
        throw new AppError("Wardens cannot access Owner QR payment receipts.", 403, "FORBIDDEN_OWNER_CLAIM");
      }
      assertCanAccessBuilding(actor, claim.buildingId);
    } else if (actor.role !== "OWNER") {
      throw new AppError("Access denied.", 403, "FORBIDDEN");
    }

    if (claim.status !== "APPROVED") {
      throw new AppError(
        "Rent receipt is only available for approved payments.",
        400,
        "RECEIPT_UNAVAILABLE"
      );
    }

    const settings = await getEffectiveSettingsForBuilding(claim.buildingId);
    const { searchParams } = new URL(request.url);
    const isDownload = searchParams.get("download") === "1";

    const safeReceipt = escapeHtml(claim.receiptNumber || `RCP-${String(claim._id).slice(-6).toUpperCase()}`);
    const safePgName = escapeHtml(settings?.pgName || "Warden PG");
    const safePgAddr = escapeHtml([settings?.address, settings?.city].filter(Boolean).join(", "));
    const safePgPhone = escapeHtml(settings?.contactPhone || "");
    const safeTenant = escapeHtml(claim.tenantName || "Resident");
    const safeRoom = escapeHtml(
      [
        claim.buildingName ? claim.buildingName : "",
        `Room ${claim.roomNumber || "-"}`,
        `Bed ${claim.bedNumber || "-"}`,
      ]
        .filter(Boolean)
        .join(" · ")
    );
    const safeMonth = escapeHtml(claim.billingMonth || "-");
    const safeAmount = escapeHtml(formatINR(claim.amountPaid, { showZeroDecimals: true }));
    const safeUtr = escapeHtml(claim.utrNumber || "Verified Screenshot Proof");
    const safePaidTo = escapeHtml(claim.paidTo === "WARDEN" ? "Warden UPI QR" : "Owner UPI QR");
    const safeVerifiedAt = escapeHtml(
      claim.verifiedAt ? formatDateTimeIST(claim.verifiedAt) : formatDateDDMMMYYYY(claim.updatedAt)
    );
    const safeVerifiedBy = escapeHtml(
      claim.verifiedBy?.name ? `${claim.verifiedBy.name} (${claim.verifiedBy.role})` : "Authorized Staff"
    );

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Rent Receipt ${safeReceipt} — ${safePgName}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
      background: #F6F7F9;
      color: #0F172A;
    }
    .sheet {
      max-width: 680px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
    }
    .header {
      background: #4F46E5;
      color: #FFFFFF;
      padding: 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }
    .brand { font-size: 20px; font-weight: 800; margin: 0; }
    .sub { font-size: 12px; opacity: 0.9; margin: 4px 0 0; }
    .badge {
      display: inline-block;
      background: #ECFDF5;
      color: #047857;
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.03em;
    }
    .body { padding: 24px; }
    .amount-box {
      background: #EEF2FF;
      border: 1px solid rgba(79, 70, 229, 0.2);
      border-radius: 12px;
      padding: 16px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 20px;
      flex-wrap: wrap;
    }
    .amount-label { font-size: 12px; font-weight: 600; color: #4338CA; text-transform: uppercase; letter-spacing: 0.04em; }
    .amount-val { font-size: 26px; font-weight: 800; font-variant-numeric: tabular-nums; color: #0F172A; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 10px 0; border-bottom: 1px solid #E2E8F0; font-size: 13px; vertical-align: top; }
    td.k { color: #64748B; width: 42%; font-weight: 500; }
    td.v { color: #0F172A; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
    .footer {
      margin-top: 20px;
      padding-top: 14px;
      border-top: 1px dashed #CBD5E1;
      font-size: 11px;
      color: #64748B;
      line-height: 1.5;
      text-align: center;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .sheet { border: none; box-shadow: none; border-radius: 0; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="brand">${safePgName}</h1>
        ${safePgAddr ? `<p class="sub">${safePgAddr}</p>` : ""}
        ${safePgPhone ? `<p class="sub">Contact: ${safePgPhone}</p>` : ""}
      </div>
      <div style="text-align:right">
        <div class="badge">VERIFIED &amp; PAID</div>
        <p class="sub" style="font-variant-numeric:tabular-nums;margin-top:8px;">Receipt: <strong>${safeReceipt}</strong></p>
      </div>
    </div>
    <div class="body">
      <div class="amount-box">
        <span class="amount-label">Amount Received</span>
        <span class="amount-val">${safeAmount}</span>
      </div>
      <table>
        <tbody>
          <tr><td class="k">Received From</td><td class="v">${safeTenant}</td></tr>
          <tr><td class="k">Accommodation</td><td class="v">${safeRoom}</td></tr>
          <tr><td class="k">Billing Month</td><td class="v">${safeMonth}</td></tr>
          <tr><td class="k">Payment Channel</td><td class="v">${safePaidTo}</td></tr>
          <tr><td class="k">UTR / Reference</td><td class="v">${safeUtr}</td></tr>
          <tr><td class="k">Verified On (IST)</td><td class="v">${safeVerifiedAt}</td></tr>
          <tr><td class="k">Verified By</td><td class="v">${safeVerifiedBy}</td></tr>
        </tbody>
      </table>
      <p class="footer">
        This is a computer-generated rent payment receipt issued by ${safePgName} and does not require a physical signature. Valid for personal accounting and HRA records.
      </p>
    </div>
  </div>
</body>
</html>`;

    const fileReceipt = String(claim.receiptNumber || "receipt").replace(/[^A-Za-z0-9_-]/g, "");
    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="rent-receipt-${fileReceipt}.html"`,
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none';",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
