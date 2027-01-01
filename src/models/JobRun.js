import mongoose from "mongoose";

const JobRunSchema = new mongoose.Schema(
  {
    jobName: { type: String, required: true, trim: true },
    runKey: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["RUNNING", "COMPLETED", "FAILED"],
      required: true,
      default: "RUNNING",
    },
    startedAt: { type: Date, required: true, default: Date.now },
    finishedAt: { type: Date, default: null },
    lockedUntil: { type: Date, required: true },
    attempts: { type: Number, default: 1, min: 1 },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    errorMessage: { type: String, default: "" },
  },
  {
    timestamps: true,
    collection: "job_runs",
  }
);

JobRunSchema.index({ runKey: 1 }, { unique: true });
JobRunSchema.index({ jobName: 1, startedAt: -1 });

export const JobRun = mongoose.models.JobRun || mongoose.model("JobRun", JobRunSchema);
