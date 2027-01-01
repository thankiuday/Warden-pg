import mongoose from "mongoose";

const MeterAllocationSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    tenantName: { type: String, required: true },
    bedNumber: { type: String, required: true },
    daysOccupied: { type: Number, default: 30, min: 1 },
    shareRatio: { type: Number, required: true },
    amountPaise: { type: Number, required: true, min: 0 },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: "Subscription", default: null },
  },
  { _id: false }
);

const MeterReadingSchema = new mongoose.Schema(
  {
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    roomNumber: { type: String, required: true, trim: true },
    billingMonth: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}$/, "billingMonth must be YYYY-MM"],
    },
    previousReading: { type: Number, required: true, min: 0 },
    currentReading: { type: Number, required: true, min: 0 },
    isMeterReset: { type: Boolean, default: false },
    resetBaseReading: { type: Number, default: 0, min: 0 },
    unitsConsumed: { type: Number, required: true, min: 0 },
    freeUnitsApplied: { type: Number, required: true, min: 0 },
    billableUnits: { type: Number, required: true, min: 0 },
    ratePerUnitPaise: { type: Number, required: true, min: 0 },
    totalBillPaise: { type: Number, required: true, min: 0 },

    isSuspicious: { type: Boolean, default: false },
    suspiciousReason: { type: String, default: "" },
    status: {
      type: String,
      enum: ["RECORDED", "FLAGGED", "APPROVED", "BILLED"],
      default: "RECORDED",
    },

    allocations: { type: [MeterAllocationSchema], default: [] },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    notes: { type: String, trim: true, default: "" },
  },
  {
    timestamps: true,
    collection: "meter_readings",
  }
);

MeterReadingSchema.index(
  { roomId: 1, billingMonth: 1 },
  {
    unique: true,
    partialFilterExpression: { roomId: { $type: "objectId" } },
  }
);
MeterReadingSchema.index({ buildingId: 1, billingMonth: 1 });
MeterReadingSchema.index({ billingMonth: 1, status: 1 });

export const MeterReading =
  mongoose.models.MeterReading || mongoose.model("MeterReading", MeterReadingSchema);
