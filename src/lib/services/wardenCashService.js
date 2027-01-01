import mongoose from "mongoose";
import { Expense, LedgerEntry, User, WardenSettlement } from "../../models/index.js";
import { AppError } from "../apiResponse.js";
import { getIstCalendarParts } from "../ist.js";
import { createLedgerEntry, generateTxRef } from "../ledger.js";
import { formatINR, rupeesToPaise } from "../money.js";
import { recordAuditLog } from "../audit.js";

/**
 * Calculate Warden Cash Position strictly from verified financial records:
 *   Approved Warden QR Collections
 * - Approved Warden Cash Expenses
 * - Recorded Settlements
 * +/- Authorized Ledger Adjustments
 */
export async function calculateWardenCashPosition({ wardenId = null } = {}) {
  const validWardenId =
    wardenId && mongoose.isValidObjectId(wardenId)
      ? new mongoose.Types.ObjectId(wardenId)
      : null;

  const ledgerMatch = { accountBucket: "WARDEN_CASH" };
  const expenseMatch = { paidFrom: "WARDEN_CASH", approvalStatus: "APPROVED" };
  const settlementMatch = {};

  if (validWardenId) {
    ledgerMatch.$or = [{ staffId: validWardenId }, { verifiedBy: validWardenId }];
    expenseMatch.loggedBy = validWardenId;
    settlementMatch.wardenId = validWardenId;
  }

  const [ledgerAgg, approvedExpensesAgg, settlementsAgg] = await Promise.all([
    LedgerEntry.aggregate([
      { $match: ledgerMatch },
      {
        $group: {
          _id: { type: "$type", direction: "$direction" },
          total: { $sum: "$amount" },
        },
      },
    ]),
    Expense.aggregate([
      { $match: expenseMatch },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    WardenSettlement.aggregate([
      { $match: settlementMatch },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
  ]);

  let approvedWardenCollections = 0;
  let adjustmentCredits = 0;
  let adjustmentDebits = 0;

  for (const row of ledgerAgg) {
    const { type, direction } = row._id;
    if (
      (type === "RENT_COLLECTION" || type === "ELECTRICITY_COLLECTION") &&
      direction === "CREDIT"
    ) {
      approvedWardenCollections += row.total;
    } else if (type === "ADJUSTMENT" || type === "REVERSAL") {
      if (direction === "CREDIT") adjustmentCredits += row.total;
      else adjustmentDebits += row.total;
    }
  }

  const approvedWardenExpenses = approvedExpensesAgg[0]?.total || 0;
  const recordedSettlements = settlementsAgg[0]?.total || 0;
  const netAdjustments = adjustmentCredits - adjustmentDebits;

  const cashPosition =
    approvedWardenCollections -
    approvedWardenExpenses -
    recordedSettlements +
    netAdjustments;

  return {
    approvedWardenCollections,
    approvedWardenExpenses,
    recordedSettlements,
    netAdjustments,
    cashPosition,
  };
}

/**
 * Owner one-tap settlement of Warden cash balance with idempotency protection.
 */
export async function settleWardenCash({
  actor,
  amountRupees,
  referenceNumber = "",
  idempotencyKey,
  wardenId = null,
  note = "",
  request = null,
}) {
  if (actor.role !== "OWNER") {
    throw new AppError("Only the Owner can record Warden settlements.", 403, "FORBIDDEN");
  }

  const amountPaise = rupeesToPaise(amountRupees);
  if (amountPaise < 100) {
    throw new AppError("Settlement amount must be at least ₹1.", 400, "INVALID_AMOUNT");
  }

  if (!idempotencyKey) {
    throw new AppError("Settlement idempotency key is required.", 400, "IDEMPOTENCY_REQUIRED");
  }

  if (wardenId) {
    if (!mongoose.isValidObjectId(wardenId)) {
      throw new AppError("Invalid Warden ID.", 400, "INVALID_ID");
    }
    const w = await User.findOne({ _id: wardenId, role: "WARDEN", isDeleted: { $ne: true } })
      .select("_id")
      .lean();
    if (!w) {
      throw new AppError("Warden account not found.", 404, "NOT_FOUND");
    }
  }

  const existing = await WardenSettlement.findOne({ idempotencyKey }).lean();
  if (existing) {
    throw new AppError(
      "This settlement was already recorded.",
      409,
      "DUPLICATE_SETTLEMENT"
    );
  }

  // Enforce: settlement can NEVER exceed available verified Warden cash position.
  const position = await calculateWardenCashPosition({ wardenId });
  if (amountPaise > position.cashPosition) {
    throw new AppError(
      `Settlement amount (${formatINR(amountPaise)}) exceeds available Warden cash position (${formatINR(Math.max(0, position.cashPosition))}).`,
      400,
      "EXCEEDS_CASH_POSITION"
    );
  }

  const ref = (referenceNumber || generateTxRef("STL")).trim().toUpperCase();
  const expenseQuery = {
    paidFrom: "WARDEN_CASH",
    approvalStatus: "APPROVED",
    isSettledWithOwner: false,
  };
  if (wardenId) {
    expenseQuery.loggedBy = wardenId;
  }

  // Only settle expenses cleanly on full handover (when remaining cash reaches 0)
  const isFullHandover = amountPaise === position.cashPosition;
  const unsettledExpenses = isFullHandover
    ? await Expense.find(expenseQuery).select("_id")
    : [];

  let settlement;
  try {
    settlement = await WardenSettlement.create({
      wardenId,
      amount: amountPaise,
      settledAt: new Date(),
      referenceNumber: ref,
      idempotencyKey,
      settledBy: actor._id,
      note,
      expenseIdsSettled: unsettledExpenses.map((e) => e._id),
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(
        "This settlement was already recorded.",
        409,
        "DUPLICATE_SETTLEMENT"
      );
    }
    throw err;
  }

  if (unsettledExpenses.length > 0) {
    await Expense.updateMany(
      { _id: { $in: unsettledExpenses.map((e) => e._id) }, isSettledWithOwner: false },
      { $set: { isSettledWithOwner: true, settlementId: settlement._id } }
    );
  }

  await createLedgerEntry({
    type: "WARDEN_SETTLEMENT",
    amount: amountPaise,
    direction: "DEBIT",
    accountBucket: "WARDEN_CASH",
    staffId: wardenId,
    settlementId: settlement._id,
    billingMonth: getIstCalendarParts(new Date()).monthKey,
    createdBy: actor._id,
    verifiedBy: actor._id,
    description: `Warden cash settled with Owner (Ref: ${ref})${note ? ` — ${note}` : ""}`,
  });

  await recordAuditLog({
    actor,
    action: "WARDEN_CASH_SETTLED",
    entityType: "WardenSettlement",
    entityId: settlement._id,
    summary: `Settled ${formatINR(amountPaise)} Warden cash (Ref: ${ref})`,
    metadata: { referenceNumber: ref, expensesMarked: unsettledExpenses.length },
    request,
  });

  return settlement;
}
