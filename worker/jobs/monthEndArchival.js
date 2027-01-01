import fs from "fs/promises";
import { connectDB } from "../../src/lib/db.js";
import { getMonthKey } from "../../src/lib/ist.js";
import { isCloudinaryConfigured, uploadAndVerifyFile } from "../../src/lib/cloudinary.js";
import { resolveSafeUploadPath, safeDeleteLocalFile } from "../../src/lib/upload.js";
import { writeMonthlyWorkbookTempFile } from "../../src/lib/excel.js";
import {
  BackupRecord,
  Expense,
  PaymentClaim,
  Ticket,
} from "../../src/models/index.js";
import { withJobLock } from "./jobLock.js";

async function archiveCollectionFiles({
  Model,
  query,
  pathField,
  subFolder,
  uploadFn,
}) {
  const docs = await Model.find(query).select(`+${pathField}`);
  let archived = 0;
  let failed = 0;

  for (const doc of docs) {
    const relPath = doc[pathField];
    if (!relPath) {
      doc.isArchived = true;
      await doc.save();
      continue;
    }

    try {
      const absPath = resolveSafeUploadPath(relPath);
      await fs.access(absPath);

      const uploaded = await uploadFn({
        localPath: absPath,
        subFolder,
        resourceType: "image",
      });

      // Only update DB and delete local file AFTER upload & verification succeed
      doc.cloudinaryUrl = uploaded.secureUrl;
      doc.cloudinaryPublicId = uploaded.publicId;
      doc.isArchived = true;
      await doc.save();

      await safeDeleteLocalFile(absPath);
      archived += 1;
    } catch (err) {
      failed += 1;
      console.error(`[ARCHIVE_FILE_ERROR] ${Model.modelName}:${doc._id}`, err?.message);
    }
  }

  return { total: docs.length, archived, failed };
}

/**
 * Month-end archival & 4-sheet Excel export job.
 */
export async function runMonthEndArchival({
  billingMonth = getMonthKey(),
  manual = false,
  triggeredBy = null,
  uploadFn = uploadAndVerifyFile,
} = {}) {
  await connectDB();

  if (!isCloudinaryConfigured() && uploadFn === uploadAndVerifyFile) {
    throw new Error("Cloudinary is not configured. Cannot run month-end archival.");
  }

  const runKey = manual
    ? `month-end-archive:${billingMonth}:manual:${Date.now()}`
    : `month-end-archive:${billingMonth}`;

  const lockRes = await withJobLock(
    { jobName: "month-end-archival", runKey, leaseMinutes: 45, force: manual },
    async () => {
      const claimsRes = await archiveCollectionFiles({
        Model: PaymentClaim,
        query: { billingMonth, isArchived: false },
        pathField: "localFilePath",
        subFolder: `archives/${billingMonth}/claims`,
        uploadFn,
      });

      const ticketsRes = await archiveCollectionFiles({
        Model: Ticket,
        query: { monthKey: billingMonth, isArchived: false },
        pathField: "localImagePath",
        subFolder: `archives/${billingMonth}/tickets`,
        uploadFn,
      });

      const expensesRes = await archiveCollectionFiles({
        Model: Expense,
        query: { billingMonth, isArchived: false },
        pathField: "localBillPhotoPath",
        subFolder: `archives/${billingMonth}/expenses`,
        uploadFn,
      });

      // Generate & archive 4-sheet Excel workbook
      const { fullPath, fileName, sizeBytes } = await writeMonthlyWorkbookTempFile(billingMonth);
      let excelRecord = null;
      try {
        const uploadedExcel = await uploadFn({
          localPath: fullPath,
          subFolder: `reports/${billingMonth}`,
          resourceType: "raw",
          publicId: fileName,
        });

        excelRecord = await BackupRecord.create({
          backupKey: `excel-${billingMonth}-${Date.now()}`,
          type: "MONTHLY_EXCEL",
          billingMonth,
          cloudinaryUrl: uploadedExcel.secureUrl,
          cloudinaryPublicId: uploadedExcel.publicId,
          sizeBytes,
          status: "VERIFIED",
          triggeredBy,
          details: { claimsRes, ticketsRes, expensesRes },
        });
      } finally {
        await fs.unlink(fullPath).catch(() => {});
      }

      const anyFailed =
        claimsRes.failed > 0 || ticketsRes.failed > 0 || expensesRes.failed > 0;

      if (anyFailed) {
        throw new Error(
          `Partial archive failure (claims: ${claimsRes.failed}, tickets: ${ticketsRes.failed}, expenses: ${expensesRes.failed})`
        );
      }

      return {
        billingMonth,
        claimsRes,
        ticketsRes,
        expensesRes,
        excelUrl: excelRecord?.cloudinaryUrl || "",
      };
    }
  );

  return {
    billingMonth,
    ...(lockRes.result || {}),
    skipped: lockRes.skipped,
  };
}
