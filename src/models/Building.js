import mongoose from "mongoose";

export const GENDER_POLICIES = ["BOYS", "GIRLS", "CO_LIVING"];
export const BUILDING_STATUSES = ["ACTIVE", "MAINTENANCE", "ARCHIVED"];

const BuildingSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 12,
      match: [/^[A-Z0-9-]+$/, "Building code can only contain uppercase letters, numbers, and hyphens"],
    },
    address: { type: String, trim: true, maxlength: 300, default: "" },
    city: { type: String, trim: true, maxlength: 80, default: "" },
    landmark: { type: String, trim: true, maxlength: 120, default: "" },
    totalFloors: { type: Number, required: true, default: 1, min: 1, max: 30 },
    genderPolicy: {
      type: String,
      enum: GENDER_POLICIES,
      required: true,
      default: "CO_LIVING",
    },
    status: {
      type: String,
      enum: BUILDING_STATUSES,
      required: true,
      default: "ACTIVE",
    },

    // Optional per-building overrides (null / empty falls back to global PgSettings)
    wifiSsid: { type: String, trim: true, default: "" },
    wifiPassword: { type: String, trim: true, default: "" },
    electricityRatePerUnitPaise: { type: Number, default: null, min: 0 },
    electricityFreeUnitsPerRoom: { type: Number, default: null, min: 0 },
    electricitySharingPolicy: {
      type: String,
      enum: ["EQUAL_ROOMMATES", "PRORATA_DAYS", ""],
      default: "",
    },
    utilityBillingCycle: {
      type: String,
      enum: ["BI_MONTHLY", "MONTHLY"],
      default: "BI_MONTHLY",
    },
    houseRules: { type: [String], default: [] },

    isDefault: { type: Boolean, default: false },
    notes: { type: String, trim: true, maxlength: 400, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  {
    timestamps: true,
    collection: "buildings",
  }
);

BuildingSchema.index({ code: 1 }, { unique: true });
BuildingSchema.index({ status: 1, name: 1 });

export const Building =
  mongoose.models.Building || mongoose.model("Building", BuildingSchema);
