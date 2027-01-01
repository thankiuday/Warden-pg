import mongoose from "mongoose";

export const AC_PAYMENT_SCOPES = ["SELF", "ALL_ROOMMATES"];
export const AC_CLAIM_STATUSES = ["PENDING", "APPROVED", "REJECTED"];

const CoveredShareSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    tenantName: { type: String, required: true, trim: true },
    bedNumber: { type: String, required: true, trim: true },
    amountPaise: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const AcBillPaymentClaimSchema = new mongoose.Schema(
  {
    meterReadingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MeterReading",
      required: true,
    },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    roomNumber: { type: String, required: true, trim: true },
    billingMonth: {
      type: String,
      required: true,
      match: [/^\d{4}-(0[1-9]|1[0-2])$/, "billingMonth must be YYYY-MM"],
    },
    periodLabel: { type: String, trim: true, default: "" },

    payerTenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    payerTenantName: { type: String, required: true, trim: true },
    paymentScope: {
      type: String,
      enum: AC_PAYMENT_SCOPES,
      required: true,
      default: "SELF",
    },
    coveredTenantIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
    coveredShares: { type: [CoveredShareSchema], default: [] },
    amountPaidPaise: { type: Number, required: true, min: 100 }, // integer paise (>= ₹1)

    paidTo: { type: String, enum: ["OWNER"], required: true, default: "OWNER" },
    receiverId: { type: mongoose.Schema.Types.ObjectId, ref: "PaymentReceiver", default: null },
    utrNumber: {
      type: String,
      required: false,
      default: "",
      trim: true,
      uppercase: true,
      match: [/^$|^\d{12}$/, "UTR number must be a valid 12-digit reference"],
    },

    localFilePath: { type: String, select: false, default: "" },
    cloudinaryUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    fileSize: { type: Number, default: 0 },

    status: { type: String, enum: AC_CLAIM_STATUSES, required: true, default: "PENDING" },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    verifiedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: "" },
    receiptNumber: { type: String, default: "" },
  },
  {
    timestamps: true,
    collection: "ac_bill_payment_claims",
  }
);

AcBillPaymentClaimSchema.index(
  { utrNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ["PENDING", "APPROVED"] },
      utrNumber: { $type: "string", $gt: "" },
    },
  }
);
AcBillPaymentClaimSchema.index({ meterReadingId: 1, status: 1, createdAt: -1 });
AcBillPaymentClaimSchema.index({ payerTenantId: 1, createdAt: -1 });
AcBillPaymentClaimSchema.index({ coveredTenantIds: 1, createdAt: -1 });
AcBillPaymentClaimSchema.index({ status: 1, createdAt: -1 });

export const AcBillPaymentClaim =
  mongoose.models.AcBillPaymentClaim ||
  mongoose.model("AcBillPaymentClaim", AcBillPaymentClaimSchema);
