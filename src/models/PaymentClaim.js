import mongoose from "mongoose";

export const CLAIM_STATUSES = ["PENDING", "APPROVED", "REJECTED"];

const PaymentClaimSchema = new mongoose.Schema(
  {
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: "Subscription", required: true },
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    tenantName: { type: String, required: true, trim: true },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomNumber: { type: String, required: true, trim: true },
    bedNumber: { type: String, required: true, trim: true },
    billingMonth: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}$/, "billingMonth must be YYYY-MM"],
    },

    amountPaid: { type: Number, required: true, min: 100 }, // integer paise (>= ₹1)
    paidTo: { type: String, enum: ["OWNER", "WARDEN"], required: true },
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
    isArchived: { type: Boolean, default: false },
    mimeType: { type: String, default: "" },
    fileSize: { type: Number, default: 0 },

    status: { type: String, enum: CLAIM_STATUSES, required: true, default: "PENDING" },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    verifiedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: "" },
    receiptNumber: { type: String, default: "" },
  },
  {
    timestamps: true,
    collection: "payment_claims",
  }
);

// Prevent duplicate pending or approved claims for the same non-empty 12-digit UTR
PaymentClaimSchema.index(
  { utrNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ["PENDING", "APPROVED"] },
      utrNumber: { $type: "string", $gt: "" },
    },
  }
);
PaymentClaimSchema.index({ tenantId: 1, createdAt: -1 });
PaymentClaimSchema.index({ paidTo: 1, status: 1, createdAt: -1 });
PaymentClaimSchema.index({ subscriptionId: 1, status: 1 });
PaymentClaimSchema.index({ billingMonth: 1, isArchived: 1 });

export const PaymentClaim =
  mongoose.models.PaymentClaim || mongoose.model("PaymentClaim", PaymentClaimSchema);
