import mongoose from "mongoose";

export const LEAD_STATUSES = ["NEW", "FOLLOW_UP", "VISITED", "CONVERTED", "LOST"];

const LeadSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    preferredRoomType: { type: String, enum: ["AC", "NON_AC", "ANY"], default: "ANY" },
    preferredSharing: { type: String, trim: true, maxlength: 30, default: "" },
    expectedMoveInDate: { type: Date, default: null },
    followUpDate: { type: Date, default: null },
    budgetPaise: { type: Number, default: 0, min: 0 },
    source: { type: String, trim: true, maxlength: 40, default: "WALK_IN" },
    status: { type: String, enum: LEAD_STATUSES, default: "NEW" },
    notes: { type: String, trim: true, maxlength: 400, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "leads" }
);

LeadSchema.index({ status: 1, followUpDate: 1 });
LeadSchema.index({ buildingId: 1, status: 1 });

export const Lead = mongoose.models.Lead || mongoose.model("Lead", LeadSchema);
