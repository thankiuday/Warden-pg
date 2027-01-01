import mongoose from "mongoose";

const BackupRecordSchema = new mongoose.Schema(
  {
    backupKey: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["DB_BACKUP", "MONTH_END_ARCHIVE", "MONTHLY_EXCEL"],
      required: true,
    },
    billingMonth: { type: String, default: "" },
    cloudinaryUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    sizeBytes: { type: Number, default: 0 },
    sha256: { type: String, default: "" },
    status: {
      type: String,
      enum: ["PENDING", "VERIFIED", "FAILED", "EXPIRED_PRUNED"],
      required: true,
      default: "PENDING",
    },
    retentionExpiresAt: { type: Date, default: null },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    errorMessage: { type: String, default: "" },
    triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  {
    timestamps: true,
    collection: "backup_records",
  }
);

BackupRecordSchema.index({ backupKey: 1 }, { unique: true });
BackupRecordSchema.index({ type: 1, createdAt: -1 });
BackupRecordSchema.index({ retentionExpiresAt: 1, status: 1 });

export const BackupRecord =
  mongoose.models.BackupRecord || mongoose.model("BackupRecord", BackupRecordSchema);
