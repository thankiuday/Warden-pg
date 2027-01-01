import mongoose from "mongoose";

export const STAFF_ROLES = [
  "OWNER",
  "WARDEN",
  "COOK",
  "HOUSEKEEPING",
  "SECURITY",
  "ELECTRICIAN",
  "PLUMBER",
  "OTHER",
];
export const STAFF_AVAILABILITY = ["AVAILABLE", "ON_LEAVE", "INACTIVE"];

const StaffContactSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    role: { type: String, enum: STAFF_ROLES, required: true },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null }, // null = all buildings
    buildingName: { type: String, trim: true, default: "" },
    customTitle: { type: String, trim: true, maxlength: 80, default: "" },
    callNumber: { type: String, required: true, trim: true, maxlength: 20 },
    whatsappNumber: { type: String, trim: true, maxlength: 20, default: "" },
    allowCall: { type: Boolean, default: true },
    allowWhatsapp: { type: Boolean, default: true },
    visibleToTenants: { type: Boolean, default: true },
    dutyHours: { type: String, trim: true, maxlength: 80, default: "9:00 AM - 9:00 PM" },
    status: { type: String, enum: STAFF_AVAILABILITY, required: true, default: "AVAILABLE" },
    displayOrder: { type: Number, default: 100 },
  },
  {
    timestamps: true,
    collection: "staff_contacts",
  }
);

StaffContactSchema.index({ visibleToTenants: 1, status: 1, displayOrder: 1 });

export const StaffContact =
  mongoose.models.StaffContact || mongoose.model("StaffContact", StaffContactSchema);
