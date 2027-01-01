import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { verifyDecisionSchema } from "@/lib/validators.js";
import { createLedgerEntry } from "@/lib/ledger.js";
import { formatINR } from "@/lib/money.js";
import { recordAuditLog } from "@/lib/audit.js";
import { Expense } from "@/models/index.js";

export async function PATCH(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError("Invalid expense ID.", 400, "INVALID_ID");
    }
    const body = await request.json();
    const { decision, rejectionReason } = verifyDecisionSchema.parse(body);

    if (decision === "REJECT" && rejectionReason.length < 3) {
      throw new AppError("Rejection reason is required (min 3 characters).", 400, "REASON_REQUIRED");
    }

    const expense = await Expense.findOneAndUpdate(
      { _id: id, approvalStatus: "PENDING" },
      {
        $set: {
          approvalStatus: decision === "APPROVE" ? "APPROVED" : "REJECTED",
          approvedBy: actor._id,
          approvedAt: new Date(),
          rejectionReason: decision === "REJECT" ? rejectionReason : "",
        },
      },
      { new: true }
    );

    if (!expense) {
      const exists = await Expense.findById(id).select("approvalStatus").lean();
      if (!exists) throw new AppError("Expense not found.", 404, "NOT_FOUND");
      throw new AppError(
        `This expense has already been ${exists.approvalStatus.toLowerCase()}.`,
        409,
        "ALREADY_PROCESSED"
      );
    }

    if (decision === "APPROVE") {
      await createLedgerEntry({
        type: "EXPENSE",
        amount: expense.amount,
        direction: "DEBIT",
        accountBucket: expense.paidFrom === "WARDEN_CASH" ? "WARDEN_CASH" : "EXPENSE_OUTFLOW",
        expenseId: expense._id,
        billingMonth: expense.billingMonth,
        createdBy: actor._id,
        verifiedBy: actor._id,
        description: `Approved Expense (${expense.category}): ${expense.note}`,
      });
    }

    await recordAuditLog({
      actor,
      action: decision === "APPROVE" ? "EXPENSE_APPROVED" : "EXPENSE_REJECTED",
      entityType: "Expense",
      entityId: expense._id,
      summary: `${decision === "APPROVE" ? "Approved" : "Rejected"} ${formatINR(expense.amount)} expense`,
      request,
    });

    return okResponse({ expense }, `Expense ${decision.toLowerCase()}d`);
  } catch (err) {
    return handleApiError(err);
  }
}
