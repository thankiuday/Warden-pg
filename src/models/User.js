import mongoose from "mongoose";

export const USER_ROLES = ["OWNER", "WARDEN", "TENANT"];
export const USER_STATUSES = ["ACTIVE", "RESERVED", "CHECKED_OUT", "SUSPENDED", "INACTIVE", "DELETED"];
export const POLICE_STATUSES = ["PENDING", "SUBMITTED", "VERIFIED", "REJECTED"];
export const BILLING_CYCLE_TYPES = ["FIXED_FIRST", "ROLLING_ANNIVERSARY"];
export const DEPOSIT_STATUSES = [
  "NOT_APPLICABLE",
  "PENDING_COLLECTION",
  "HELD",
  "REFUND_PENDING",
  "REFUNDED",
  "FORFEITED",
];
export const DEPOSIT_PAYMENT_MODES = ["UPI", "CASH", "BANK_TRANSFER", ""];

const UserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: {
      type: String,
      required: true,
      trim: true,
      match: [/^[6-9]\d{9}$/, "Phone must be a valid 10-digit Indian mobile number"],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    pinHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, required: true, default: "TENANT" },
    status: { type: String, enum: USER_STATUSES, required: true, default: "ACTIVE" },

    profilePhotoUrl: { type: String, default: "" },
    occupation: { type: String, trim: true, maxlength: 120, default: "" },
    guardianName: { type: String, trim: true, maxlength: 100, default: "" },
    guardianPhone: { type: String, trim: true, maxlength: 15, default: "" },
    permanentAddress: { type: String, trim: true, maxlength: 300, default: "" },

    // Sensitive KYC fields: raw value stored AES-256-GCM encrypted; masked string shown in UI
    kycIdEncrypted: { type: String, select: false, default: "" },
    kycIdMasked: { type: String, default: "" },
    kycDocUrl: { type: String, default: "" },
    kycLocalPath: { type: String, select: false, default: "" },
    kycCloudinaryUrl: { type: String, default: "" },
    kycCloudinaryPublicId: { type: String, default: "" },
    policeVerificationStatus: {
      type: String,
      enum: POLICE_STATUSES,
      default: "PENDING",
    },

    // Current stay snapshot
    currentBuildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    currentRoomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    roomNumber: { type: String, trim: true, default: "" },
    bedNumber: { type: String, trim: true, default: "" },
    currentBedId: { type: mongoose.Schema.Types.ObjectId, ref: "RoomBed", default: null },
    // Warden scoping: empty array = access to ALL buildings; non-empty = restricted to listed buildings
    assignedBuildingIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Building" }],
      default: [],
    },
    joiningDate: { type: Date, default: null },
    checkoutDate: { type: Date, default: null },
    monthlyRent: { type: Number, default: 0, min: 0 }, // integer paise
    securityDeposit: { type: Number, default: 0, min: 0 }, // integer paise (agreed deposit amount)
    depositStatus: {
      type: String,
      enum: DEPOSIT_STATUSES,
      default: "NOT_APPLICABLE",
    },
    depositTerms: { type: String, trim: true, maxlength: 300, default: "" },
    depositCollectedAt: { type: Date, default: null },
    depositPaymentMode: { type: String, enum: DEPOSIT_PAYMENT_MODES, default: "" },
    depositPaymentRef: { type: String, trim: true, maxlength: 60, default: "" },
    depositReceivedBy: { type: String, enum: ["OWNER", "WARDEN", ""], default: "" },
    billingCycleType: {
      type: String,
      enum: BILLING_CYCLE_TYPES,
      default: "FIXED_FIRST",
    },
    agreementAcceptedAt: { type: Date, default: null },

    // Security & recovery state
    tokenVersion: { type: Number, default: 1, min: 1 },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
    recoveryCodeHash: { type: String, select: false, default: "" },
    recoveryCodeExpiresAt: { type: Date, default: null, select: false },
    recoveryCodeAttempts: { type: Number, default: 0, select: false },
    lastLoginAt: { type: Date, default: null },

    // Soft-delete & 48-hour recovery tracking
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    scheduledPurgeAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    deleteReason: { type: String, trim: true, maxlength: 300, default: "" },
    previousStatus: { type: String, enum: [...USER_STATUSES, ""], default: "" },
    previousBedId: { type: mongoose.Schema.Types.ObjectId, ref: "RoomBed", default: null },
  },
  {
    timestamps: true,
    collection: "users",
  }
);

UserSchema.index({ phone: 1 }, { unique: true });
UserSchema.index({ email: 1 }, { sparse: true });
UserSchema.index({ role: 1, status: 1 });
UserSchema.index({ roomNumber: 1, status: 1 });
UserSchema.index({ currentBuildingId: 1, status: 1 });
UserSchema.index({ isDeleted: 1, scheduledPurgeAt: 1 });

export const User = mongoose.models.User || mongoose.model("User", UserSchema);
