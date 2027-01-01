import mongoose from "mongoose";

export const EXPENSE_CATEGORIES = [
  "MAINTENANCE",
  "WATER_UTILITIES",
  "GROCERIES_MESS",
  "HOUSEKEEPING",
  "OTHER",
];
export const EXPENSE_PAID_FROM = ["WARDEN_CASH", "OWNER_DIRECT", "PG_BANK"];
export const EXPENSE_APPROVAL_STATUSES = ["PENDING", "APPROVED", "REJECTED"];

const ExpenseSchema = new mongoose.Schema(
  {
    billingMonth: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}$/, "billingMonth must be YYYY-MM"],
    },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    amount: { type: Number, required: true, min: 100 }, // integer paise
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    paidFrom: { type: String, enum: EXPENSE_PAID_FROM, required: true, default: "WARDEN_CASH" },
    note: { type: String, required: true, trim: true, maxlength: 400 },

    localBillPhotoPath: { type: String, select: false, default: "" },
    cloudinaryUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    isArchived: { type: Boolean, default: false },

    isSettledWithOwner: { type: Boolean, default: false },
    settlementId: { type: mongoose.Schema.Types.ObjectId, ref: "WardenSettlement", default: null },
    loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvalStatus: {
      type: String,
      enum: EXPENSE_APPROVAL_STATUSES,
      required: true,
      default: "PENDING",
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: "" },
  },
  {
    timestamps: true,
    collection: "expenses",
  }
);

ExpenseSchema.index({ billingMonth: 1, paidFrom: 1, approvalStatus: 1 });
ExpenseSchema.index({ loggedBy: 1, createdAt: -1 });
ExpenseSchema.index({ isSettledWithOwner: 1, paidFrom: 1 });
ExpenseSchema.index({ billingMonth: 1, isArchived: 1 });

export const Expense = mongoose.models.Expense || mongoose.model("Expense", ExpenseSchema);
