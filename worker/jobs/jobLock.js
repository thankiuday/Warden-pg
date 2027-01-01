import { JobRun } from "../../src/models/index.js";

/**
 * Acquire an idempotent distributed job lock in MongoDB (`job_runs`).
 * - Prevents duplicate execution of the same runKey (unless `allowRetryIfFailed` or stale lock expired).
 * - Recovers cleanly if a previous worker process crashed mid-job (lockedUntil < now).
 */
export async function withJobLock(
  { jobName, runKey, leaseMinutes = 20, force = false },
  fn
) {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + leaseMinutes * 60 * 1000);

  let jobDoc = null;
  try {
    jobDoc = await JobRun.create({
      jobName,
      runKey,
      status: "RUNNING",
      startedAt: now,
      lockedUntil,
      attempts: 1,
    });
  } catch (err) {
    if (err?.code !== 11000) throw err;

    // Existing runKey found — check if completed, actively locked, or stale/failed
    const existing = await JobRun.findOne({ runKey });
    if (!existing) throw err;

    if (existing.status === "COMPLETED" && !force) {
      return { skipped: true, reason: "ALREADY_COMPLETED", jobRun: existing.toObject() };
    }

    if (existing.status === "RUNNING" && new Date(existing.lockedUntil) > now && !force) {
      return { skipped: true, reason: "LOCK_ACTIVE", jobRun: existing.toObject() };
    }

    // Acquire stale or failed lock atomically
    jobDoc = await JobRun.findOneAndUpdate(
      {
        _id: existing._id,
        $or: [
          { status: "FAILED" },
          { status: "RUNNING", lockedUntil: { $lte: now } },
          ...(force ? [{ status: "COMPLETED" }] : []),
        ],
      },
      {
        $set: {
          status: "RUNNING",
          startedAt: now,
          lockedUntil,
          errorMessage: "",
        },
        $inc: { attempts: 1 },
      },
      { new: true }
    );

    if (!jobDoc) {
      return { skipped: true, reason: "CONCURRENT_LOCK" };
    }
  }

  try {
    const result = await fn();
    jobDoc.status = "COMPLETED";
    jobDoc.finishedAt = new Date();
    jobDoc.summary = result || {};
    await jobDoc.save();
    return { skipped: false, result, jobRun: jobDoc.toObject() };
  } catch (err) {
    jobDoc.status = "FAILED";
    jobDoc.finishedAt = new Date();
    jobDoc.errorMessage = String(err?.message || "Unknown job error").slice(0, 600);
    await jobDoc.save();
    throw err;
  }
}
