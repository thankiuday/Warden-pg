import mongoose from "mongoose";

export const UTILITY_BILLING_CYCLES = ["BI_MONTHLY", "MONTHLY"];
export const UTILITY_BILL_STATUSES = ["UNPAID", "PAID"];

const BuildingUtilityBillSchema = new mongoose.Schema(
  {
    buildingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Building",
      required: true,
    },
    buildingName: { type: String, trim: true, default: "" },
    billingCycle: {
      type: String,
      enum: UTILITY_BILLING_CYCLES,
      required: true,
      default: "BI_MONTHLY",
    },
    periodStart: {
      type: String,
      required: true,
      match: [/^\d{4}-(0[1-9]|1[0-2])$/, "periodStart must be YYYY-MM"],
    },
    periodEnd: {
      type: String,
      required: true,
      match: [/^\d{4}-(0[1-9]|1[0-2])$/, "periodEnd must be YYYY-MM"],
    },
    periodLabel: { type: String, trim: true, default: "" },
    totalUnits: { type: Number, default: null, min: 0 },
    billAmountPaise: { type: Number, required: true, min: 100 }, // integer paise
    dueDate: { type: Date, default: null },
    status: {
      type: String,
      enum: UTILITY_BILL_STATUSES,
      required: true,
      default: "UNPAID",
    },
    paidAt: { type: Date, default: null },
    paymentRef: { type: String, trim: true, maxlength: 80, default: "" },
    notes: { type: String, trim: true, maxlength: 400, default: "" },

    localPhotoPath: { type: String, select: false, default: "" },
    cloudinaryUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    fileSize: { type: Number, default: 0 },

    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  {
    timestamps: true,
    collection: "building_utility_bills",
  }
);

BuildingUtilityBillSchema.index(
  { buildingId: 1, periodStart: 1, periodEnd: 1 },
  { unique: true }
);
BuildingUtilityBillSchema.index({ periodStart: -1, status: 1 });

export const BuildingUtilityBill =
  mongoose.models.BuildingUtilityBill ||
  mongoose.model("BuildingUtilityBill", BuildingUtilityBillSchema);
