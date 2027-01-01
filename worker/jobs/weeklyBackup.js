import fs from "fs/promises";
import path from "path";
import { connectDB } from "../../src/lib/db.js";
import { getEnv } from "../../src/lib/env.js";
import { getIstCalendarParts } from "../../src/lib/ist.js";
import { encryptBackupFile, runMongodumpArchive } from "../../src/lib/backup.js";
import {
  deleteRemoteResource,
  isCloudinaryConfigured,
  uploadAndVerifyFile,
} from "../../src/lib/cloudinary.js";
import { BackupRecord } from "../../src/models/index.js";
import { withJobLock } from "./jobLock.js";

const RETENTION_DAYS = 28;

/**
 * Weekly encrypted database backup job (Sunday 2:00 AM IST):
 * 1. Run mongodump against local MongoDB -> gzip archive.
 * 2. Encrypt with AES-256-GCM.
 * 3. Upload as raw resource to Cloudinary & verify remote existence.
 * 4. Record BackupRecord with 28-day retention.
 * 5. Prune expired backups beyond 28 days.
 */
export async function runWeeklyEncryptedBackup({
  manual = false,
  triggeredBy = null,
  dumpFn = runMongodumpArchive,
  uploadFn = uploadAndVerifyFile,
} = {}) {
  await connectDB();
  const env = getEnv();
  const dateKey = getIstCalendarParts(new Date()).dateKey;
  const runKey = manual ? `db-backup:manual:${Date.now()}` : `db-backup:${dateKey}`;

  if (!isCloudinaryConfigured() && uploadFn === uploadAndVerifyFile) {
    throw new Error("Cloudinary is not configured. Offsite backup upload aborted.");
  }

  const lockRes = await withJobLock(
    { jobName: "weekly-encrypted-backup", runKey, leaseMinutes: 45, force: manual },
    async () => {
      await fs.mkdir(env.backupTmpDir, { recursive: true });
      const stamp = `${dateKey}-${Date.now()}`;
      const rawArchivePath = path.join(env.backupTmpDir, `pg_manager-${stamp}.gz`);
      const encPath = `${rawArchivePath}.enc`;

      const record = await BackupRecord.create({
        backupKey: `db-backup-${stamp}`,
        type: "DB_BACKUP",
        status: "PENDING",
        triggeredBy,
      });

      try {
        await dumpFn({ mongoUri: env.mongoUri, archivePath: rawArchivePath });
        const encMeta = await encryptBackupFile(rawArchivePath, encPath);

        const uploaded = await uploadFn({
          localPath: encPath,
          subFolder: "db-backups",
          resourceType: "raw",
          publicId: `pg_manager-${stamp}.gz.enc`,
        });

        record.cloudinaryUrl = uploaded.secureUrl;
        record.cloudinaryPublicId = uploaded.publicId;
        record.sizeBytes = encMeta.sizeBytes;
        record.sha256 = encMeta.sha256;
        record.status = "VERIFIED";
        record.retentionExpiresAt = new Date(
          Date.now() + RETENTION_DAYS * 24 * 60 * 60 * 1000
        );
        await record.save();

        // Enforce 28-day retention cleanup
        const expired = await BackupRecord.find({
          type: "DB_BACKUP",
          status: "VERIFIED",
          retentionExpiresAt: { $lte: new Date() },
        });

        let prunedCount = 0;
        for (const oldRec of expired) {
          if (oldRec.cloudinaryPublicId) {
            const deleted = await deleteRemoteResource(oldRec.cloudinaryPublicId, "raw");
            if (deleted) {
              oldRec.status = "EXPIRED_PRUNED";
              await oldRec.save();
              prunedCount += 1;
            }
          }
        }

        return {
          backupId: String(record._id),
          status: record.status,
          cloudinaryPublicId: record.cloudinaryPublicId,
          sizeBytes: record.sizeBytes,
          sha256: record.sha256,
          prunedCount,
        };
      } catch (err) {
        record.status = "FAILED";
        record.errorMessage = String(err?.message || "Backup failed").slice(0, 600);
        await record.save();
        throw err;
      } finally {
        await fs.unlink(rawArchivePath).catch(() => {});
        await fs.unlink(encPath).catch(() => {});
      }
    }
  );

  return lockRes.result || { status: "SKIPPED" };
}
