import mongoose from "mongoose";

const PgSettingsSchema = new mongoose.Schema(
  {
    singletonKey: { type: String, default: "DEFAULT", unique: true },
    pgName: { type: String, required: true, trim: true, default: "Warden PG Residency" },
    address: { type: String, trim: true, default: "" },
    city: { type: String, trim: true, default: "Bengaluru" },
    contactPhone: { type: String, trim: true, default: "" },
    contactEmail: { type: String, trim: true, default: "" },

    wifiSsid: { type: String, trim: true, default: "" },
    wifiPassword: { type: String, trim: true, default: "" },
    houseRules: { type: [String], default: [
      "Quiet hours from 10:30 PM to 6:30 AM.",
      "Prior intimation required for late entry after 11:00 PM.",
      "No unauthorized guests in rooms without Warden/Owner approval.",
      "Rent is due on or before the cycle due date.",
    ]},

    defaultBillingCycleType: {
      type: String,
      enum: ["FIXED_FIRST", "ROLLING_ANNIVERSARY"],
      default: "ROLLING_ANNIVERSARY",
    },
    fixedBillingDay: { type: Number, default: 1, min: 1, max: 28 },
    paymentGraceDays: { type: Number, default: 5, min: 0, max: 15 },
    overdueRepeatDays: { type: Number, default: 3, min: 1, max: 14 },
    securityDepositEnabled: { type: Boolean, default: true },
    defaultSecurityDepositMonths: { type: Number, default: 1, min: 0, max: 12 },
    noticePeriodDays: { type: Number, default: 30, min: 0, max: 90 },
    noticePenaltyDays: { type: Number, default: 15, min: 0, max: 90 },

    electricityRatePerUnitPaise: { type: Number, default: 900, min: 0 }, // ₹9/unit default
    electricityFreeUnitsPerRoom: { type: Number, default: 0, min: 0 },
    electricitySharingPolicy: {
      type: String,
      enum: ["EQUAL_ROOMMATES", "PRORATA_DAYS"],
      default: "EQUAL_ROOMMATES",
    },

    allowPartialPayments: { type: Boolean, default: true },
    requirePaymentScreenshot: { type: Boolean, default: true },
    reminderDaysBeforeDue: { type: Number, default: 3, min: 1, max: 15 },
    emailNotificationsEnabled: { type: Boolean, default: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  {
    timestamps: true,
    collection: "pg_settings",
  }
);

export const PgSettings =
  mongoose.models.PgSettings || mongoose.model("PgSettings", PgSettingsSchema);
