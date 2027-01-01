import mongoose from "mongoose";

const DayMenuSchema = new mongoose.Schema(
  {
    day: {
      type: String,
      enum: ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"],
      required: true,
    },
    breakfast: { type: String, trim: true, maxlength: 160, default: "" },
    lunch: { type: String, trim: true, maxlength: 160, default: "" },
    dinner: { type: String, trim: true, maxlength: 160, default: "" },
  },
  { _id: false }
);

const MessMenuSchema = new mongoose.Schema(
  {
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    enabled: { type: Boolean, default: true },
    days: { type: [DayMenuSchema], default: [] },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, collection: "mess_menus" }
);

MessMenuSchema.index({ buildingId: 1 }, { unique: true });

export const MessMenu =
  mongoose.models.MessMenu || mongoose.model("MessMenu", MessMenuSchema);

const MealSkipSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    tenantName: { type: String, required: true, trim: true },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    roomNumber: { type: String, trim: true, default: "" },
    dateKey: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, "dateKey must be YYYY-MM-DD"],
    },
    mealType: { type: String, enum: ["BREAKFAST", "LUNCH", "DINNER"], required: true },
    skipped: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "meal_skips" }
);

MealSkipSchema.index({ tenantId: 1, dateKey: 1, mealType: 1 }, { unique: true });
MealSkipSchema.index({ buildingId: 1, dateKey: 1, mealType: 1 });

export const MealSkip =
  mongoose.models.MealSkip || mongoose.model("MealSkip", MealSkipSchema);
