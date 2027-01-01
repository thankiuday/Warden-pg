import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { getMonthKey } from "@/lib/ist.js";
import { createLedgerEntry } from "@/lib/ledger.js";
import { formatINR, rupeesToPaise } from "@/lib/money.js";
import { requireRole } from "@/lib/rbac.js";
import { monthKeySchema } from "@/lib/validators.js";
import { StaffContact, StaffSalaryPayment } from "@/models/index.js";

export const dynamic = "force-dynamic";

const createSalarySchema = z.object({
  staffId: z.string().min(1),
  buildingId: z.string().nullable().optional(),
  billingMonth: monthKeySchema.optional(),
  type: z.enum(["SALARY", "ADVANCE", "BONUS"]).default("SALARY"),
  amountRupees: z.coerce.number().min(1).max(500000),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER"]).default("CASH"),
  referenceNumber: z.string().trim().max(80).optional().default(""),
  notes: z.string().trim().max(300).optional().default(""),
});

export async function GET(request) {
  try {
    await requireRole(request, ["OWNER"]);
    const { searchParams } = new URL(request.url);
    const billingMonth = searchParams.get("billingMonth") || getMonthKey();
    const filter = billingMonth === "ALL" ? {} : { billingMonth: monthKeySchema.parse(billingMonth) };

    const [payments, staffList] = await Promise.all([
      StaffSalaryPayment.find(filter).sort({ paidAt: -1 }).limit(150).lean(),
      StaffContact.find({ status: { $ne: "INACTIVE" } }).select("name role buildingId").sort({ name: 1 }).lean(),
    ]);
    const totalPaise = payments.reduce((s, p) => s + Number(p.amountPaise || 0), 0);
    return okResponse({ payments, staffList, totalPaise, billingMonth });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();
    const parsed = createSalarySchema.parse(body);

    if (!mongoose.isValidObjectId(parsed.staffId)) {
      throw new AppError("Invalid staff ID.", 400, "INVALID_ID");
    }
    const staff = await StaffContact.findById(parsed.staffId).lean();
    if (!staff) throw new AppError("Staff member not found.", 404, "NOT_FOUND");

    const billingMonth = parsed.billingMonth || getMonthKey();
    const amountPaise = rupeesToPaise(parsed.amountRupees);
    const buildingId = parsed.buildingId || staff.buildingId || null;

    const payment = await StaffSalaryPayment.create({
      staffId: staff._id,
      staffName: staff.name,
      staffRole: staff.role,
      buildingId,
      billingMonth,
      type: parsed.type,
      amountPaise,
      paymentMode: parsed.paymentMode,
      referenceNumber: parsed.referenceNumber,
      notes: parsed.notes,
      recordedBy: actor._id,
    });

    await createLedgerEntry({
      type: "EXPENSE",
      amount: amountPaise,
      direction: "DEBIT",
      accountBucket: "EXPENSE_OUTFLOW",
      buildingId,
      billingMonth,
      createdBy: actor._id,
      verifiedBy: actor._id,
      description: `Staff ${parsed.type.toLowerCase()} paid to ${staff.name} (${staff.role}, ${parsed.paymentMode})`,
    });

    await recordAuditLog({
      actor,
      action: "STAFF_SALARY_PAID",
      entityType: "StaffSalaryPayment",
      entityId: payment._id,
      summary: `Paid ${formatINR(amountPaise)} ${parsed.type} to ${staff.name} (${billingMonth})`,
      request,
    });

    return okResponse({ payment }, "Staff salary payment recorded", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
