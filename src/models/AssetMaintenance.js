import mongoose from "mongoose";

export const ASSET_CATEGORIES = [
  "AC_SERVICE",
  "RO_FILTER",
  "WATER_TANK",
  "WIFI_RENEWAL",
  "INVERTER_BATTERY",
  "FIRE_EXTINGUISHER",
  "PEST_CONTROL",
  "OTHER",
];

const AssetMaintenanceSchema = new mongoose.Schema(
  {
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomNumber: { type: String, trim: true, default: "" },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, enum: ASSET_CATEGORIES, default: "OTHER" },
    intervalDays: { type: Number, default: 90, min: 7, max: 730 },
    lastServicedAt: { type: Date, default: null },
    nextDueAt: { type: Date, required: true },
    vendorName: { type: String, trim: true, maxlength: 100, default: "" },
    vendorPhone: { type: String, trim: true, maxlength: 20, default: "" },
    estimatedCostPaise: { type: Number, default: 0, min: 0 },
    notes: { type: String, trim: true, maxlength: 300, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "asset_maintenance" }
);

AssetMaintenanceSchema.index({ buildingId: 1, nextDueAt: 1 });

export const AssetMaintenance =
  mongoose.models.AssetMaintenance ||
  mongoose.model("AssetMaintenance", AssetMaintenanceSchema);
