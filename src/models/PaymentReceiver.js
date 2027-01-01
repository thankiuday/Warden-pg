import mongoose from "mongoose";

const PaymentReceiverSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["OWNER", "WARDEN"], required: true },
    receiverName: { type: String, required: true, trim: true, maxlength: 100 },
    upiId: { type: String, required: true, trim: true, maxlength: 120 },
    qrImageUrl: { type: String, default: "" },
    localQrPath: { type: String, select: false, default: "" },
    cloudinaryUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  {
    timestamps: true,
    collection: "payment_receivers",
  }
);

PaymentReceiverSchema.index({ role: 1, isActive: 1 });

export const PaymentReceiver =
  mongoose.models.PaymentReceiver || mongoose.model("PaymentReceiver", PaymentReceiverSchema);
