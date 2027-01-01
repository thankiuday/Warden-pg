import mongoose from "mongoose";

export const ROOM_STATUSES = ["ACTIVE", "MAINTENANCE", "INACTIVE"];

const RoomSchema = new mongoose.Schema(
  {
    buildingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Building",
      required: true,
    },
    floor: { type: Number, required: true, min: 0, max: 30 },
    roomNumber: { type: String, required: true, trim: true, maxlength: 20 },
    sharingType: {
      type: String,
      enum: ["SINGLE", "DOUBLE", "TRIPLE", "QUAD", "DORM"],
      required: true,
      default: "DOUBLE",
    },
    roomType: {
      type: String,
      enum: ["AC", "NON_AC"],
      required: true,
      default: "NON_AC",
    },
    baseRent: { type: Number, required: true, min: 0 }, // integer paise per bed
    attachedBathroom: { type: Boolean, default: true },
    hasBalcony: { type: Boolean, default: false },
    lastMeterReading: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ROOM_STATUSES,
      required: true,
      default: "ACTIVE",
    },
    notes: { type: String, trim: true, maxlength: 300, default: "" },
  },
  {
    timestamps: true,
    collection: "rooms",
  }
);

RoomSchema.index({ buildingId: 1, roomNumber: 1 }, { unique: true });
RoomSchema.index({ buildingId: 1, floor: 1, roomType: 1 });
RoomSchema.index({ buildingId: 1, status: 1 });

export const Room = mongoose.models.Room || mongoose.model("Room", RoomSchema);
