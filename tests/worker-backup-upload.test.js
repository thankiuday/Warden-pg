import fs from "fs/promises";
import os from "os";
import path from "path";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret } from "@/lib/auth.js";
import { encryptBackupFile, decryptBackupFile } from "@/lib/backup.js";
import { generateMonthlyWorkbookBuffer } from "@/lib/excel.js";
import { enqueueEmailOutbox, processOutboxBatch } from "@/lib/mailer.js";
import { resolveSafeUploadPath, saveUploadedFile } from "@/lib/upload.js";
import { istDateToUtcStart } from "@/lib/ist.js";
import { withJobLock } from "../worker/jobs/jobLock.js";
import { runDailyRentReminders } from "../worker/jobs/dailyReminders.js";
import { runMonthEndArchival } from "../worker/jobs/monthEndArchival.js";
import {
  NotificationOutbox,
  PaymentClaim,
  Subscription,
  User,
} from "@/models/index.js";

describe("Worker Jobs, Outbox, Archival, Encrypted Backups, Uploads & Excel", () => {
  let tmpUploadDir;

  beforeAll(async () => {
    tmpUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "warden-pg-uploads-"));
    process.env.UPLOAD_ROOT = tmpUploadDir;
    process.env.BACKUP_TMP_DIR = path.join(tmpUploadDir, "backups");
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
    await fs.rm(tmpUploadDir, { recursive: true, force: true }).catch(() => {});
  });

  it("prevents duplicate cron job execution with JobRun lock", async () => {
    let executions = 0;
    const first = await withJobLock({ jobName: "test-job", runKey: "test:2026-12-18" }, async () => {
      executions += 1;
      return { ok: true };
    });
    const second = await withJobLock({ jobName: "test-job", runKey: "test:2026-12-18" }, async () => {
      executions += 1;
      return { ok: true };
    });

    expect(first.skipped).toBe(false);
    expect(second.skipped).toBe(true);
    expect(executions).toBe(1);
  });

  it("pauses rent reminders while a PENDING claim exists and sends when none exists", async () => {
    const t1 = await User.create({
      name: "Tenant Pending",
      phone: "9555555551",
      email: "t1@example.com",
      pinHash: hashSecret("1111"),
      role: "TENANT",
      status: "ACTIVE",
      roomNumber: "101",
      bedNumber: "A",
    });
    const t2 = await User.create({
      name: "Tenant Due",
      phone: "9555555552",
      email: "t2@example.com",
      pinHash: hashSecret("1111"),
      role: "TENANT",
      status: "ACTIVE",
      roomNumber: "101",
      bedNumber: "B",
    });

    const sub1 = await Subscription.create({
      tenantId: t1._id,
      roomNumber: "101",
      bedNumber: "A",
      billingMonth: "2026-12",
      cycleStart: istDateToUtcStart(2026, 12, 1),
      cycleEnd: istDateToUtcStart(2026, 12, 31),
      dueDate: istDateToUtcStart(2026, 12, 5),
      baseRent: 800000,
      totalAmount: 800000,
      paidAmount: 0,
      status: "ACTIVE",
    });

    await Subscription.create({
      tenantId: t2._id,
      roomNumber: "101",
      bedNumber: "B",
      billingMonth: "2026-12",
      cycleStart: istDateToUtcStart(2026, 12, 1),
      cycleEnd: istDateToUtcStart(2026, 12, 31),
      dueDate: istDateToUtcStart(2026, 12, 5),
      baseRent: 800000,
      totalAmount: 800000,
      paidAmount: 0,
      status: "ACTIVE",
    });

    await PaymentClaim.create({
      subscriptionId: sub1._id,
      tenantId: t1._id,
      tenantName: t1.name,
      roomNumber: "101",
      bedNumber: "A",
      billingMonth: "2026-12",
      amountPaid: 800000,
      paidTo: "OWNER",
      utrNumber: "112233445566",
      status: "PENDING",
    });

    const res = await runDailyRentReminders({ now: istDateToUtcStart(2026, 12, 18) });
    expect(res.result.skippedPendingClaim).toBe(1);
    expect(res.result.remindersQueued).toBe(1);
  });

  it("retries failed SMTP outbox deliveries and marks SENT on recovery", async () => {
    await enqueueEmailOutbox({
      recipientEmail: "retry@example.com",
      template: "PIN_RECOVERY",
      subject: "Code",
      payload: { code: "123456" },
    });

    const failStats = await processOutboxBatch({
      sendFn: async () => {
        throw new Error("SMTP temporarily unavailable");
      },
    });
    expect(failStats.retried).toBe(1);

    // Move nextRetryAt to past and retry with healthy SMTP
    await NotificationOutbox.updateMany({}, { $set: { nextRetryAt: new Date(Date.now() - 1000) } });
    const okStats = await processOutboxBatch({
      sendFn: async () => ({ messageId: "ok-1" }),
    });
    expect(okStats.sent).toBe(1);
  });

  it("compresses images to WebP, blocks path traversal, and preserves local files on failed archival", async () => {
    // Path traversal blocked
    expect(() => resolveSafeUploadPath("../../etc/passwd")).toThrow(/Invalid file path/i);

    const pngBuf = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC",
      "base64"
    );
    const saved = await saveUploadedFile({
      file: { buffer: pngBuf },
      category: "payment",
      monthKey: "2026-12",
    });
    expect(saved.mimeType).toBe("image/webp");
    expect(saved.fileSize).toBeLessThanOrEqual(80 * 1024);

    const t = await User.create({
      name: "Arch Tenant",
      phone: "9444444441",
      pinHash: hashSecret("1111"),
      role: "TENANT",
      status: "ACTIVE",
    });
    const sub = await Subscription.create({
      tenantId: t._id,
      roomNumber: "101",
      bedNumber: "A",
      billingMonth: "2026-12",
      cycleStart: istDateToUtcStart(2026, 12, 1),
      cycleEnd: istDateToUtcStart(2026, 12, 31),
      dueDate: istDateToUtcStart(2026, 12, 5),
      baseRent: 800000,
      totalAmount: 800000,
    });

    const claim = await PaymentClaim.create({
      subscriptionId: sub._id,
      tenantId: t._id,
      tenantName: t.name,
      roomNumber: "101",
      bedNumber: "A",
      billingMonth: "2026-12",
      amountPaid: 800000,
      paidTo: "OWNER",
      utrNumber: "554433221100",
      localFilePath: saved.relativePath,
      status: "APPROVED",
    });

    // Simulate Cloudinary outage -> local file MUST NOT be deleted
    await expect(
      runMonthEndArchival({
        billingMonth: "2026-12",
        manual: true,
        uploadFn: async () => {
          throw new Error("Cloudinary outage");
        },
      })
    ).rejects.toThrow();

    const absPath = resolveSafeUploadPath(saved.relativePath);
    await expect(fs.access(absPath)).resolves.toBeUndefined();

    // Now simulate successful Cloudinary upload & verify -> local file is pruned
    const okArchive = await runMonthEndArchival({
      billingMonth: "2026-12",
      manual: true,
      uploadFn: async ({ publicId }) => ({
        publicId: publicId || "mock/pub-1",
        secureUrl: "https://res.cloudinary.com/demo/image/upload/mock.webp",
      }),
    });
    expect(okArchive.claimsRes.archived).toBe(1);
    const updatedClaim = await PaymentClaim.findById(claim._id);
    expect(updatedClaim.isArchived).toBe(true);
    await expect(fs.access(absPath)).rejects.toThrow();
  });

  it("encrypts and decrypts backups with AES-256-GCM and detects corruption", async () => {
    const rawFile = path.join(tmpUploadDir, "sample.gz");
    const encFile = path.join(tmpUploadDir, "sample.gz.enc");
    const decFile = path.join(tmpUploadDir, "sample.dec.gz");

    const original = Buffer.from("mock-gzip-mongodb-backup-payload-1234567890");
    await fs.writeFile(rawFile, original);

    await encryptBackupFile(rawFile, encFile);
    await decryptBackupFile(encFile, decFile);
    const restored = await fs.readFile(decFile);
    expect(restored.equals(original)).toBe(true);

    // Tamper 1 byte -> GCM auth tag must reject
    const encBytes = await fs.readFile(encFile);
    encBytes[20] = encBytes[20] ^ 0xff;
    await fs.writeFile(encFile, encBytes);
    await expect(decryptBackupFile(encFile, decFile)).rejects.toThrow();
  });

  it("generates an 11-sheet ExcelJS management workbook", async () => {
    const buf = await generateMonthlyWorkbookBuffer("2026-12");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Business Summary",
      "Who Owes Money",
      "Tenants Master",
      "Building Electricity",
      "Rent Cycles",
      "Rent Payments",
      "AC Bills (By Tenant)",
      "AC Payments Log",
      "Expenses & Salaries",
      "Checkouts & Deposits",
      "Tickets & Ops",
    ]);
  });
});
