import mongoose from "mongoose";

const CheckoutSettlementSchema = new mongoose.Schema(
  {
    securityDeposit: { type: Number, default: 0 }, // paise
    advanceAdjustment: { type: Number, default: 0 }, // paise
    outstandingRent: { type: Number, default: 0 }, // paise
    electricityDues: { type: Number, default: 0 }, // paise
    damages: { type: Number, default: 0 }, // paise
    noticePenalty: { type: Number, default: 0 }, // paise
    netRefund: { type: Number, default: 0 }, // paise (can be negative if tenant owes more)
    refundUtr: { type: String, trim: true, default: "" },
    refundDate: { type: Date, default: null },
    receiptNumber: { type: String, default: "" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    notes: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const TenantStaySchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    roomBedId: { type: mongoose.Schema.Types.ObjectId, ref: "RoomBed", required: true },
    floor: { type: Number, required: true },
    roomNumber: { type: String, required: true, trim: true },
    bedNumber: { type: String, required: true, trim: true },
    checkInDate: { type: Date, required: true },
    checkOutDate: { type: Date, default: null },
    status: {
      type: String,
      enum: ["ACTIVE", "TRANSFERRED", "CHECKED_OUT"],
      required: true,
      default: "ACTIVE",
    },
    monthlyRent: { type: Number, required: true, min: 0 }, // integer paise
    securityDeposit: { type: Number, default: 0, min: 0 }, // integer paise
    billingCycleType: {
      type: String,
      enum: ["FIXED_FIRST", "ROLLING_ANNIVERSARY"],
      default: "FIXED_FIRST",
    },
    transferReason: { type: String, trim: true, default: "" },
    checkoutSettlement: { type: CheckoutSettlementSchema, default: null },
  },
  {
    timestamps: true,
    collection: "tenant_stays",
  }
);

TenantStaySchema.index({ tenantId: 1, status: 1, checkInDate: -1 });
TenantStaySchema.index({ roomNumber: 1, checkInDate: -1 });

export const TenantStay =
  mongoose.models.TenantStay || mongoose.model("TenantStay", TenantStaySchema);
