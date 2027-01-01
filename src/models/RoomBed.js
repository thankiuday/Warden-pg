import mongoose from "mongoose";

export const SHARING_TYPES = ["SINGLE", "DOUBLE", "TRIPLE", "QUAD", "DORM"];
export const ROOM_TYPES = ["AC", "NON_AC"];
export const BED_STATUSES = ["VACANT", "RESERVED", "OCCUPIED", "MAINTENANCE"];

const RoomBedSchema = new mongoose.Schema(
  {
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    floor: { type: Number, required: true, min: 0, max: 30 },
    roomNumber: { type: String, required: true, trim: true, maxlength: 20 },
    bedNumber: { type: String, required: true, trim: true, maxlength: 20 },
    sharingType: { type: String, enum: SHARING_TYPES, required: true, default: "DOUBLE" },
    roomType: { type: String, enum: ROOM_TYPES, required: true, default: "NON_AC" },
    baseRent: { type: Number, required: true, min: 0 }, // integer paise
    hasRentOverride: { type: Boolean, default: false },
    status: { type: String, enum: BED_STATUSES, required: true, default: "VACANT" },

    currentTenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    // Reservation metadata
    reservedForName: { type: String, trim: true, default: "" },
    reservedForPhone: { type: String, trim: true, default: "" },
    reservedAdvanceAmount: { type: Number, default: 0, min: 0 }, // integer paise
    reservedAt: { type: Date, default: null },
    expectedCheckInDate: { type: Date, default: null },
    reservationExpiresAt: { type: Date, default: null },
    reservationNotes: { type: String, trim: true, default: "" },

    lastMeterReading: { type: Number, default: 0, min: 0 },
    expectedVacantDate: { type: Date, default: null },
    leaveNoticeId: { type: mongoose.Schema.Types.ObjectId, ref: "LeaveNotice", default: null },
  },
  {
    timestamps: true,
    collection: "rooms_beds",
  }
);

RoomBedSchema.index(
  { roomId: 1, bedNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { roomId: { $type: "objectId" } },
  }
);
RoomBedSchema.index({ buildingId: 1, roomNumber: 1, bedNumber: 1 });
RoomBedSchema.index({ buildingId: 1, status: 1 });
RoomBedSchema.index(
  { currentTenantId: 1 },
  {
    unique: true,
    partialFilterExpression: { currentTenantId: { $type: "objectId" } },
  }
);
RoomBedSchema.index({ floor: 1, status: 1 });
RoomBedSchema.index({ status: 1, reservationExpiresAt: 1 });

export const RoomBed = mongoose.models.RoomBed || mongoose.model("RoomBed", RoomBedSchema);
