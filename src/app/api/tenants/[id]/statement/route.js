import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, assertTenantSelfOrStaff, requireAuth } from "@/lib/rbac.js";
import { buildTenantStatement } from "@/lib/ledger.js";
import { formatDateDDMMMYYYY } from "@/lib/ist.js";
import { formatINR } from "@/lib/money.js";
import { User } from "@/models/index.js";

export const dynamic = "force-dynamic";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function csvCell(value) {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request, context) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid tenant ID.", 400, "INVALID_ID");
    }
    assertTenantSelfOrStaff(actor, id);

    if (actor.role === "WARDEN") {
      const targetUser = await User.findById(id).select("role currentBuildingId").lean();
      if (!targetUser || targetUser.role !== "TENANT") {
        throw new AppError("Tenant not found.", 404, "NOT_FOUND");
      }
      assertCanAccessBuilding(actor, targetUser.currentBuildingId);
    }

    const statement = await buildTenantStatement(id, actor);
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format");

    if (format === "csv") {
      const rows = [
        ["Date", "Reference", "Type", "Direction", "Amount (INR)", "Description"],
        ...statement.ledgerEntries.map((e) => [
          csvCell(formatDateDDMMMYYYY(e.occurredAt)),
          csvCell(e.txRef),
          csvCell(e.type),
          csvCell(e.direction),
          csvCell((e.amount / 100).toFixed(2)),
          csvCell(e.description || ""),
        ]),
      ];
      const csv = rows.map((r) => r.join(",")).join("\n");
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="statement-${statement.tenant.phone}.csv"`,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (format === "html") {
      const safeName = escapeHtml(statement.tenant.name);
      const safePhone = escapeHtml(statement.tenant.phone);
      const safeRoom = escapeHtml(statement.tenant.roomNumber || "-");
      const safeBed = escapeHtml(statement.tenant.bedNumber || "-");
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Financial Statement - ${safeName}</title>
      <style>body{font-family:Inter,Arial,sans-serif;max-width:820px;margin:24px auto;padding:0 16px;color:#111827}
      table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #e5e7eb;padding:8px;text-align:left;font-size:13px}
      th{background:#f6f7f9}.num{text-align:right;font-variant-numeric:tabular-nums}.card{border:1px solid #e5e7eb;border-radius:12px;padding:16px;margin:12px 0}</style></head>
      <body><h2>Tenant Financial Statement</h2>
      <div class="card"><strong>${safeName}</strong> (${safePhone}) — Room ${safeRoom} Bed ${safeBed}<br/>
      Joined: ${escapeHtml(formatDateDDMMMYYYY(statement.tenant.joiningDate))} | Outstanding Balance: <strong>${escapeHtml(formatINR(statement.summary.outstandingBalance))}</strong></div>
      <div class="card">Rent Charged: ${escapeHtml(formatINR(statement.summary.totalRentCharged))} | Electricity: ${escapeHtml(formatINR(statement.summary.totalElectricityCharged))} | Approved Payments: ${escapeHtml(formatINR(statement.summary.approvedPaymentsAmount))} | Security Deposit Held: ${escapeHtml(formatINR(statement.summary.netDepositBalance))}</div>
      <table><thead><tr><th>Date</th><th>Ref</th><th>Type</th><th>Description</th><th class="num">Amount</th></tr></thead><tbody>
      ${statement.ledgerEntries.map((e) => `<tr><td>${escapeHtml(formatDateDDMMMYYYY(e.occurredAt))}</td><td>${escapeHtml(e.txRef)}</td><td>${escapeHtml(e.type)}</td><td>${escapeHtml(e.description)}</td><td class="num">${e.direction === "DEBIT" ? "-" : "+"}${escapeHtml(formatINR(e.amount))}</td></tr>`).join("")}
      </tbody></table></body></html>`;

      return new NextResponse(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="statement-${statement.tenant.phone}.html"`,
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none';",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    return okResponse(statement);
  } catch (err) {
    return handleApiError(err);
  }
}
