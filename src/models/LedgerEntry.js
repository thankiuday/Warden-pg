import mongoose from "mongoose";

export const LEDGER_TYPES = [
  "RENT_COLLECTION",
  "ELECTRICITY_COLLECTION",
  "DEPOSIT_RECEIPT",
  "DEPOSIT_REFUND",
  "ADVANCE_RECEIPT",
  "ADVANCE_ADJUSTMENT",
  "EXPENSE",
  "WARDEN_SETTLEMENT",
  "ADJUSTMENT",
  "REVERSAL",
];

export const LEDGER_DIRECTIONS = ["CREDIT", "DEBIT"];
export const ACCOUNT_BUCKETS = [
  "OWNER_UPI",
  "WARDEN_CASH",
  "SECURITY_DEPOSIT",
  "EXPENSE_OUTFLOW",
  "GENERAL",
];

const LedgerEntrySchema = new mongoose.Schema(
  {
    txRef: { type: String, required: true, trim: true, uppercase: true },
    type: { type: String, enum: LEDGER_TYPES, required: true },
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Ledger amount must be an integer in paise",
      },
    },
    direction: { type: String, enum: LEDGER_DIRECTIONS, required: true },
    accountBucket: { type: String, enum: ACCOUNT_BUCKETS, required: true, default: "GENERAL" },

    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    claimId: { type: mongoose.Schema.Types.ObjectId, ref: "PaymentClaim", default: null },
    expenseId: { type: mongoose.Schema.Types.ObjectId, ref: "Expense", default: null },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: "Subscription", default: null },
    settlementId: { type: mongoose.Schema.Types.ObjectId, ref: "WardenSettlement", default: null },

    billingMonth: {
      type: String,
      default: "",
      match: [/^$|^\d{4}-\d{2}$/, "billingMonth must be YYYY-MM"],
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    occurredAt: { type: Date, required: true, default: Date.now },
    description: { type: String, required: true, trim: true, maxlength: 400 },
    reversalOfEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LedgerEntry",
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "ledger_entries",
  }
);

// Immutability guards: completed financial ledger entries must NEVER be silently edited or deleted.
function blockMutation(next) {
  next(new Error("Ledger entries are immutable. Create a REVERSAL entry instead."));
}
LedgerEntrySchema.pre("save", function blockExistingSave(next) {
  if (!this.isNew) {
    return next(new Error("Ledger entries are immutable. Create a REVERSAL entry instead."));
  }
  return next();
});
LedgerEntrySchema.pre("updateOne", blockMutation);
LedgerEntrySchema.pre("updateMany", blockMutation);
LedgerEntrySchema.pre("findOneAndUpdate", blockMutation);
LedgerEntrySchema.pre("replaceOne", blockMutation);
LedgerEntrySchema.pre("findOneAndReplace", blockMutation);
LedgerEntrySchema.pre("deleteOne", blockMutation);
LedgerEntrySchema.pre("deleteMany", blockMutation);
LedgerEntrySchema.pre("findOneAndDelete", blockMutation);

LedgerEntrySchema.index({ txRef: 1 }, { unique: true });
LedgerEntrySchema.index({ tenantId: 1, occurredAt: -1 });
LedgerEntrySchema.index({ billingMonth: 1, type: 1 });
LedgerEntrySchema.index({ buildingId: 1, billingMonth: 1, type: 1 });
LedgerEntrySchema.index({ accountBucket: 1, occurredAt: -1 });
LedgerEntrySchema.index(
  { claimId: 1, type: 1 },
  {
    unique: true,
    partialFilterExpression: { claimId: { $type: "objectId" } },
  }
);
LedgerEntrySchema.index(
  { expenseId: 1, type: 1 },
  {
    unique: true,
    partialFilterExpression: { expenseId: { $type: "objectId" } },
  }
);
LedgerEntrySchema.index(
  { reversalOfEntryId: 1 },
  {
    unique: true,
    partialFilterExpression: { reversalOfEntryId: { $type: "objectId" } },
  }
);

export const LedgerEntry =
  mongoose.models.LedgerEntry || mongoose.model("LedgerEntry", LedgerEntrySchema);
