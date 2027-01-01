import ExcelJS from "exceljs";
import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { formatDateDDMMMYYYY } from "@/lib/ist.js";
import { paiseToRupees } from "@/lib/money.js";
import { requireRole } from "@/lib/rbac.js";
import { getDepositsOverview } from "@/lib/services/depositService.js";

export const dynamic = "force-dynamic";

function safeCell(val) {
  const s = String(val ?? "");
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function csvEscape(val) {
  const s = safeCell(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function buildDepositsWorkbookBuffer(overview) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Warden PG";
  wb.created = new Date();

  const headerStyle = (row) => {
    row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
    row.alignment = { vertical: "middle", horizontal: "left" };
    row.height = 24;
  };
  const CURRENCY_FMT = '"₹"#,##0.00';

  // Sheet 1: Deposit Accounts (Held, Pending, Refunded)
  const s1 = wb.addWorksheet("Deposit Holders");
  const title1 = s1.addRow(["Warden PG — Security Deposit Hold Ledger"]);
  title1.font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  s1.addRow([
    `Generated: ${formatDateDDMMMYYYY(new Date())} | Total On Hold: ₹${paiseToRupees(overview.summary.totalHeld).toFixed(2)} | Pending Refunds: ₹${paiseToRupees(overview.summary.totalRefundPending).toFixed(2)} | Pending Collection: ₹${paiseToRupees(overview.summary.totalPendingCollection).toFixed(2)}`,
  ]);
  s1.addRow([]);

  s1.columns = [
    { width: 22 }, // Tenant
    { width: 14 }, // Phone
    { width: 18 }, // Building
    { width: 12 }, // Room/Bed
    { width: 18 }, // Status
    { width: 14 }, // Agreed
    { width: 14 }, // Collected
    { width: 14 }, // On Hold
    { width: 14 }, // Retained
    { width: 14 }, // Refunded
    { width: 14 }, // Refund Pending
    { width: 13 }, // Mode
    { width: 11 }, // Received By
    { width: 18 }, // Ref/UTR
    { width: 14 }, // Collected Date
    { width: 32 }, // Terms
  ];

  const h1 = s1.addRow([
    "Tenant",
    "Phone",
    "Building",
    "Room / Bed",
    "Deposit Status",
    "Agreed (₹)",
    "Collected (₹)",
    "On Hold (₹)",
    "Retained (₹)",
    "Refunded (₹)",
    "Refund Pending (₹)",
    "Mode",
    "Received By",
    "Ref / UTR",
    "Collected Date",
    "Agreed Terms",
  ]);
  headerStyle(h1);

  for (const r of overview.allRecords) {
    const row = s1.addRow([
      safeCell(r.name),
      safeCell(r.phone),
      safeCell(r.buildingName || "—"),
      safeCell(r.roomNumber ? `${r.roomNumber}/${r.bedNumber}` : "—"),
      r.depositStatus.replace(/_/g, " "),
      paiseToRupees(r.agreedDepositPaise),
      paiseToRupees(r.collectedPaise),
      paiseToRupees(r.netHeldPaise),
      paiseToRupees(r.retainedPaise),
      paiseToRupees(r.refundedPaise),
      paiseToRupees(r.refundPendingPaise),
      r.depositPaymentMode || "—",
      r.depositReceivedBy || "—",
      safeCell(r.depositPaymentRef || "—"),
      r.depositCollectedAt ? formatDateDDMMMYYYY(r.depositCollectedAt) : "—",
      safeCell(r.depositTerms || "—"),
    ]);
    for (const col of [6, 7, 8, 9, 10, 11]) {
      row.getCell(col).numFmt = CURRENCY_FMT;
    }
  }

  // Sheet 2: Immutable Deposit Ledger Transactions
  const s2 = wb.addWorksheet("Deposit Transactions");
  const title2 = s2.addRow(["Warden PG — SECURITY_DEPOSIT Immutable Ledger"]);
  title2.font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  s2.addRow([]);

  s2.columns = [
    { width: 14 }, // Date
    { width: 18 }, // TxRef
    { width: 20 }, // Tenant
    { width: 14 }, // Room/Bed
    { width: 18 }, // Type
    { width: 10 }, // Direction
    { width: 15 }, // Amount
    { width: 48 }, // Description
  ];
  const h2 = s2.addRow([
    "Date",
    "Tx Ref",
    "Tenant",
    "Room / Bed",
    "Type",
    "Direction",
    "Amount (₹)",
    "Description",
  ]);
  headerStyle(h2);

  for (const e of overview.ledgerHistory) {
    const row = s2.addRow([
      formatDateDDMMMYYYY(e.occurredAt),
      safeCell(e.txRef),
      safeCell(e.tenantName),
      safeCell(e.roomNumber ? `${e.roomNumber}/${e.bedNumber}` : "—"),
      e.type,
      e.direction,
      paiseToRupees(e.amount),
      safeCell(e.description),
    ]);
    row.getCell(7).numFmt = CURRENCY_FMT;
  }

  return wb.xlsx.writeBuffer();
}

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"], { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const buildingId = searchParams.get("buildingId") || "ALL";
    const statusFilter = searchParams.get("status") || "ALL";
    const search = searchParams.get("search") || "";
    const format = (searchParams.get("format") || "json").toLowerCase();

    const overview = await getDepositsOverview({
      actor,
      buildingId,
      statusFilter,
      search,
    });

    if (format === "xlsx") {
      const buffer = await buildDepositsWorkbookBuffer(overview);
      const dateTag = new Date().toISOString().slice(0, 10);
      return new Response(buffer, {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="warden-pg-deposits-${dateTag}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "csv") {
      const header = [
        "Tenant",
        "Phone",
        "Building",
        "Room/Bed",
        "Status",
        "Agreed (INR)",
        "Collected (INR)",
        "On Hold (INR)",
        "Retained (INR)",
        "Refunded (INR)",
        "Refund Pending (INR)",
        "Mode",
        "Received By",
        "Ref/UTR",
        "Collected Date",
        "Terms",
      ];
      const rows = overview.allRecords.map((r) => [
        r.name,
        r.phone,
        r.buildingName || "",
        r.roomNumber ? `${r.roomNumber}/${r.bedNumber}` : "",
        r.depositStatus,
        paiseToRupees(r.agreedDepositPaise).toFixed(2),
        paiseToRupees(r.collectedPaise).toFixed(2),
        paiseToRupees(r.netHeldPaise).toFixed(2),
        paiseToRupees(r.retainedPaise).toFixed(2),
        paiseToRupees(r.refundedPaise).toFixed(2),
        paiseToRupees(r.refundPendingPaise).toFixed(2),
        r.depositPaymentMode || "",
        r.depositReceivedBy || "",
        r.depositPaymentRef || "",
        r.depositCollectedAt ? formatDateDDMMMYYYY(r.depositCollectedAt) : "",
        r.depositTerms || "",
      ]);
      const csv = [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
      const dateTag = new Date().toISOString().slice(0, 10);
      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="warden-pg-deposits-${dateTag}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return okResponse(overview);
  } catch (err) {
    return handleApiError(err);
  }
}
