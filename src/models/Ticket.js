import mongoose from "mongoose";

export const TICKET_CATEGORIES = [
  "MAINTENANCE",
  "FOOD_MESS",
  "BILLING_QUERY",
  "LEAVE_NOTICE",
  "DIRECT_OWNER",
];
export const TICKET_URGENCIES = ["NORMAL", "URGENT"];
export const TICKET_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "REOPENED"];

const TicketHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    byUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    byRole: { type: String, required: true },
    note: { type: String, default: "" },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const TicketSchema = new mongoose.Schema(
  {
    ticketCode: { type: String, required: true, trim: true, uppercase: true },
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    tenantName: { type: String, required: true, trim: true },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    buildingName: { type: String, trim: true, default: "" },
    roomNumber: { type: String, default: "", trim: true },
    bedNumber: { type: String, default: "", trim: true },
    monthKey: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}$/, "monthKey must be YYYY-MM"],
    },

    category: { type: String, enum: TICKET_CATEGORIES, required: true },
    isPrivateToOwner: { type: Boolean, required: true, default: false },
    urgency: { type: String, enum: TICKET_URGENCIES, required: true, default: "NORMAL" },
    subject: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },

    localImagePath: { type: String, select: false, default: "" },
    cloudinaryUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    isArchived: { type: Boolean, default: false },

    status: { type: String, enum: TICKET_STATUSES, required: true, default: "OPEN" },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    staffReply: { type: String, trim: true, maxlength: 1500, default: "" },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date, default: null },
    reopenedAt: { type: Date, default: null },

    rating: { type: Number, min: 1, max: 5, default: null },
    ratingComment: { type: String, trim: true, maxlength: 300, default: "" },
    ratedAt: { type: Date, default: null },

    history: { type: [TicketHistorySchema], default: [] },
  },
  {
    timestamps: true,
    collection: "tickets",
  }
);

// Enforce strict confidentiality invariant: DIRECT_OWNER is ALWAYS private to Owner
TicketSchema.pre("validate", function enforceDirectOwnerPrivacy(next) {
  if (this.category === "DIRECT_OWNER") {
    this.isPrivateToOwner = true;
  }
  next();
});

TicketSchema.index({ ticketCode: 1 }, { unique: true });
TicketSchema.index({ tenantId: 1, createdAt: -1 });
TicketSchema.index({ isPrivateToOwner: 1, status: 1, urgency: -1 });
TicketSchema.index({ monthKey: 1, isArchived: 1 });

export const Ticket = mongoose.models.Ticket || mongoose.model("Ticket", TicketSchema);
