import mongoose from "mongoose";

const VisitorLogSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      enum: ["VISITOR", "LATE_ENTRY", "OVERNIGHT_LEAVE"],
      required: true,
      default: "VISITOR",
    },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    tenantName: { type: String, trim: true, default: "" },
    roomNumber: { type: String, trim: true, default: "" },
    visitorName: { type: String, trim: true, maxlength: 100, default: "" },
    visitorPhone: { type: String, trim: true, maxlength: 20, default: "" },
    purpose: { type: String, trim: true, maxlength: 240, default: "" },
    entryAt: { type: Date, default: Date.now },
    exitAt: { type: Date, default: null },
    expectedReturnDate: { type: Date, default: null },
    status: {
      type: String,
      enum: ["OPEN", "CLOSED", "APPROVED", "REJECTED"],
      default: "OPEN",
    },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "visitor_logs" }
);

VisitorLogSchema.index({ buildingId: 1, createdAt: -1 });
VisitorLogSchema.index({ tenantId: 1, createdAt: -1 });

export const VisitorLog =
  mongoose.models.VisitorLog || mongoose.model("VisitorLog", VisitorLogSchema);
