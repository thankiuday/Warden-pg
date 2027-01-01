import mongoose from "mongoose";

const WardenSettlementSchema = new mongoose.Schema(
  {
    wardenId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    amount: { type: Number, required: true, min: 100 }, // integer paise
    settledAt: { type: Date, required: true, default: Date.now },
    referenceNumber: { type: String, required: true, trim: true, uppercase: true },
    idempotencyKey: { type: String, required: true, trim: true },
    settledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true, maxlength: 300, default: "" },
    expenseIdsSettled: [{ type: mongoose.Schema.Types.ObjectId, ref: "Expense" }],
  },
  {
    timestamps: true,
    collection: "warden_settlements",
  }
);

WardenSettlementSchema.index({ idempotencyKey: 1 }, { unique: true });
WardenSettlementSchema.index({ referenceNumber: 1 }, { unique: true });
WardenSettlementSchema.index({ settledAt: -1 });

export const WardenSettlement =
  mongoose.models.WardenSettlement ||
  mongoose.model("WardenSettlement", WardenSettlementSchema);
