import mongoose from "mongoose";

const ChecklistItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    condition: {
      type: String,
      enum: ["GOOD", "MINOR_WEAR", "DAMAGED", "MISSING"],
      default: "GOOD",
    },
    note: { type: String, trim: true, maxlength: 200, default: "" },
  },
  { _id: false }
);

const RoomChecklistSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["MOVE_IN", "MOVE_OUT"], required: true },
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    tenantName: { type: String, required: true, trim: true },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomNumber: { type: String, required: true, trim: true },
    bedNumber: { type: String, required: true, trim: true },
    items: { type: [ChecklistItemSchema], default: [] },
    notes: { type: String, trim: true, maxlength: 400, default: "" },
    localPhotoPath: { type: String, select: false, default: "" },
    cloudinaryUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    tenantAcknowledgedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "room_checklists" }
);

RoomChecklistSchema.index({ tenantId: 1, type: 1, createdAt: -1 });
RoomChecklistSchema.index({ buildingId: 1, createdAt: -1 });

export const RoomChecklist =
  mongoose.models.RoomChecklist || mongoose.model("RoomChecklist", RoomChecklistSchema);
