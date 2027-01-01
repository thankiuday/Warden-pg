import mongoose from "mongoose";

export const SUBSCRIPTION_STATUSES = ["ACTIVE", "EXPIRING_SOON", "OVERDUE", "CLOSED"];

const SubscriptionSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    stayId: { type: mongoose.Schema.Types.ObjectId, ref: "TenantStay", default: null },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    roomNumber: { type: String, required: true, trim: true },
    bedNumber: { type: String, required: true, trim: true },
    billingMonth: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}$/, "billingMonth must be YYYY-MM"],
    },
    cycleStart: { type: Date, required: true },
    cycleEnd: { type: Date, required: true },
    dueDate: { type: Date, required: true },

    // All amounts in integer paise
    baseRent: { type: Number, required: true, min: 0 },
    proRataDays: { type: Number, default: 0, min: 0 },
    totalCycleDays: { type: Number, default: 30, min: 1 },
    isProRata: { type: Boolean, default: false },
    proRataBreakdown: { type: String, default: "" },

    electricityShare: { type: Number, default: 0, min: 0 },
    previousArrears: { type: Number, default: 0, min: 0 },
    adjustments: { type: Number, default: 0 }, // positive adds due, negative discounts
    totalAmount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },

    status: {
      type: String,
      enum: SUBSCRIPTION_STATUSES,
      required: true,
      default: "ACTIVE",
    },
    lastReminderSentAt: { type: Date, default: null },
    reminderCount: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    collection: "subscriptions",
  }
);

SubscriptionSchema.index({ tenantId: 1, cycleStart: 1 }, { unique: true });
SubscriptionSchema.index({ tenantId: 1, billingMonth: 1 });
SubscriptionSchema.index({ status: 1, cycleEnd: 1 });
SubscriptionSchema.index({ tenantId: 1, status: 1 });
SubscriptionSchema.index({ billingMonth: 1, status: 1 });

export const Subscription =
  mongoose.models.Subscription || mongoose.model("Subscription", SubscriptionSchema);
