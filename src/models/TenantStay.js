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
    retainedDeductions: { type: Number, default: 0 }, // paise retained from deposit against dues/damages
    refundStatus: {
      type: String,
      enum: ["NOT_REQUIRED", "PENDING", "PAID", "RECEIVABLE"],
      default: "NOT_REQUIRED",
    },
    refundMode: { type: String, enum: ["UPI", "CASH", "BANK_TRANSFER", ""], default: "" },
    refundUtr: { type: String, trim: true, default: "" },
    refundDate: { type: Date, default: null },
    refundPaidAt: { type: Date, default: null },
    receiptNumber: { type: String, default: "" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    notes: { type: String, trim: true, default: "" },
    agreedRefundNotes: { type: String, trim: true, maxlength: 400, default: "" },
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
    depositStatus: {
      type: String,
      enum: [
        "NOT_APPLICABLE",
        "PENDING_COLLECTION",
        "HELD",
        "REFUND_PENDING",
        "REFUNDED",
        "FORFEITED",
      ],
      default: "NOT_APPLICABLE",
    },
    depositTerms: { type: String, trim: true, maxlength: 300, default: "" },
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
