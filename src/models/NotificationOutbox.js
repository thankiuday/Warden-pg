import mongoose from "mongoose";

const NotificationOutboxSchema = new mongoose.Schema(
  {
    recipientUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    recipientEmail: { type: String, trim: true, lowercase: true, default: "" },
    channel: { type: String, enum: ["EMAIL", "IN_APP"], required: true, default: "EMAIL" },
    template: { type: String, required: true, trim: true },
    subject: { type: String, trim: true, default: "" },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    relatedEntityType: { type: String, default: "" },
    relatedEntityId: { type: String, default: "" },
    idempotencyKey: { type: String, trim: true, default: undefined },

    status: {
      type: String,
      enum: ["PENDING", "PROCESSING", "SENT", "FAILED", "DEAD"],
      required: true,
      default: "PENDING",
    },
    retryCount: { type: Number, default: 0, min: 0 },
    maxRetries: { type: Number, default: 5, min: 1 },
    nextRetryAt: { type: Date, default: Date.now },
    lastError: { type: String, default: "" },
    sentAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: "notification_outbox",
  }
);

NotificationOutboxSchema.index({ status: 1, nextRetryAt: 1 });
NotificationOutboxSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
NotificationOutboxSchema.index({ recipientUserId: 1, createdAt: -1 });

export const NotificationOutbox =
  mongoose.models.NotificationOutbox ||
  mongoose.model("NotificationOutbox", NotificationOutboxSchema);
