import mongoose from "mongoose";

const StaffSalaryPaymentSchema = new mongoose.Schema(
  {
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: "StaffContact", required: true },
    staffName: { type: String, required: true, trim: true },
    staffRole: { type: String, trim: true, default: "" },
    buildingId: { type: mongoose.Schema.Types.ObjectId, ref: "Building", default: null },
    billingMonth: {
      type: String,
      required: true,
      match: [/^\d{4}-(0[1-9]|1[0-2])$/, "billingMonth must be YYYY-MM"],
    },
    type: { type: String, enum: ["SALARY", "ADVANCE", "BONUS"], default: "SALARY" },
    amountPaise: { type: Number, required: true, min: 100 },
    paymentMode: { type: String, enum: ["CASH", "UPI", "BANK_TRANSFER"], default: "CASH" },
    referenceNumber: { type: String, trim: true, maxlength: 80, default: "" },
    paidAt: { type: Date, default: Date.now },
    notes: { type: String, trim: true, maxlength: 300, default: "" },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "staff_salary_payments" }
);

StaffSalaryPaymentSchema.index({ billingMonth: 1, buildingId: 1 });
StaffSalaryPaymentSchema.index({ staffId: 1, billingMonth: -1 });

export const StaffSalaryPayment =
  mongoose.models.StaffSalaryPayment ||
  mongoose.model("StaffSalaryPayment", StaffSalaryPaymentSchema);
