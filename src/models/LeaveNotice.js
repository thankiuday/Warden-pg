import mongoose from "mongoose";

export const LEAVE_NOTICE_STATUSES = [
  "PENDING",
  "ACKNOWLEDGED",
  "WITHDRAWN",
  "CANCELLED",
  "COMPLETED",
];

const LeaveNoticeSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    tenantName: { type: String, required: true, trim: true },
    tenantPhone: { type: String, trim: true, default: "" },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    bedId: { type: mongoose.Schema.Types.ObjectId, ref: "RoomBed", default: null },
    roomNumber: { type: String, required: true, trim: true },
    bedNumber: { type: String, required: true, trim: true },

    noticeSubmittedAt: { type: Date, required: true, default: Date.now },
    intendedCheckoutDate: { type: Date, required: true },
    requiredNoticeDays: { type: Number, required: true, default: 30, min: 0 },
    noticeDaysGiven: { type: Number, required: true, default: 0, min: 0 },
    isShortNotice: { type: Boolean, default: false },
    shortNoticeDays: { type: Number, default: 0, min: 0 },

    reason: { type: String, trim: true, maxlength: 400, default: "" },
    staffNote: { type: String, trim: true, maxlength: 400, default: "" },
    status: {
      type: String,
      enum: LEAVE_NOTICE_STATUSES,
      required: true,
      default: "PENDING",
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: "leave_notices",
  }
);

LeaveNoticeSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
LeaveNoticeSchema.index({ buildingId: 1, status: 1, intendedCheckoutDate: 1 });

export const LeaveNotice =
  mongoose.models.LeaveNotice || mongoose.model("LeaveNotice", LeaveNoticeSchema);
