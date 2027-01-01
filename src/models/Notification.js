import mongoose from "mongoose";

export const NOTIFICATION_CATEGORIES = [
  "PAYMENT",
  "COMPLAINT",
  "ANNOUNCEMENT",
  "ROOM",
  "ACCOUNT",
  "REMINDER",
];

const NotificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    message: { type: String, required: true, trim: true, maxlength: 600 },
    category: { type: String, enum: NOTIFICATION_CATEGORIES, required: true, default: "ACCOUNT" },
    relatedEntityType: { type: String, default: "" },
    relatedEntityId: { type: String, default: "" },
    actionUrl: { type: String, default: "" },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: "notifications",
  }
);

NotificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, category: 1, createdAt: -1 });

export const Notification =
  mongoose.models.Notification || mongoose.model("Notification", NotificationSchema);
