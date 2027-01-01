import mongoose from "mongoose";

const AnnouncementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    priority: { type: String, enum: ["INFO", "URGENT"], required: true, default: "INFO" },
    isPinned: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    buildingIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Building" }],
      default: [], // empty = visible to ALL buildings
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    expiresAt: { type: Date, default: null },
    readByUserIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: "announcements",
  }
);

AnnouncementSchema.index({ isActive: 1, isPinned: -1, createdAt: -1 });
AnnouncementSchema.index({ expiresAt: 1 });

export const Announcement =
  mongoose.models.Announcement || mongoose.model("Announcement", AnnouncementSchema);
