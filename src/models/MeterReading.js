import mongoose from "mongoose";

export const METER_READING_STATUSES = [
  "PENDING_APPROVAL",
  "FLAGGED",
  "SENT",
  "PARTIALLY_PAID",
  "PAID",
  // Legacy statuses kept for backward compatibility
  "RECORDED",
  "APPROVED",
  "BILLED",
];

export const ALLOCATION_PAYMENT_STATUSES = ["UNPAID", "PENDING_VERIFICATION", "PAID"];

const MeterAllocationSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    tenantName: { type: String, required: true },
    bedNumber: { type: String, required: true },
    daysOccupied: { type: Number, default: 30, min: 1 },
    shareRatio: { type: Number, required: true },
    amountPaise: { type: Number, required: true, min: 0 },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: "Subscription", default: null },
    status: {
      type: String,
      enum: ALLOCATION_PAYMENT_STATUSES,
      default: "UNPAID",
    },
    paidAt: { type: Date, default: null },
    paidByTenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    paidByTenantName: { type: String, trim: true, default: "" },
    activeClaimId: { type: mongoose.Schema.Types.ObjectId, ref: "AcBillPaymentClaim", default: null },
    receiptNumber: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const MeterReadingSchema = new mongoose.Schema(
  {
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    roomNumber: { type: String, required: true, trim: true },
    kind: { type: String, enum: ["AC_ROOM", "LEGACY"], default: "AC_ROOM" },
    entryMode: { type: String, enum: ["METER_DIFF", "DIRECT_UNITS"], default: "METER_DIFF" },
    billingMonth: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}$/, "billingMonth must be YYYY-MM"],
    },
    periodStart: { type: String, trim: true, default: "" },
    periodEnd: { type: String, trim: true, default: "" },
    periodLabel: { type: String, trim: true, default: "" },
    previousReading: { type: Number, required: true, min: 0 },
    currentReading: { type: Number, required: true, min: 0 },
    isMeterReset: { type: Boolean, default: false },
    resetBaseReading: { type: Number, default: 0, min: 0 },
    unitsConsumed: { type: Number, required: true, min: 0 },
    freeUnitsApplied: { type: Number, required: true, min: 0 },
    billableUnits: { type: Number, required: true, min: 0 },
    ratePerUnitPaise: { type: Number, required: true, min: 0 },
    totalBillPaise: { type: Number, required: true, min: 0 },

    localPhotoPath: { type: String, select: false, default: "" },
    cloudinaryUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    fileSize: { type: Number, default: 0 },

    isSuspicious: { type: Boolean, default: false },
    suspiciousReason: { type: String, default: "" },
    status: {
      type: String,
      enum: METER_READING_STATUSES,
      default: "PENDING_APPROVAL",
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
