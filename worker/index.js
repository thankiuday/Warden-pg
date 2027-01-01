import cron from "node-cron";
import { connectDB } from "../src/lib/db.js";
import { IST_TIMEZONE, isLastDayOfMonthIst } from "../src/lib/ist.js";
import { runOutboxProcessor } from "./jobs/outboxProcessor.js";
import { runDailyRentReminders } from "./jobs/dailyReminders.js";
import { runMonthEndArchival } from "./jobs/monthEndArchival.js";
import { runWeeklyEncryptedBackup } from "./jobs/weeklyBackup.js";
import { runAccountAutoPurge } from "./jobs/accountPurge.js";

async function startWorker() {
  await connectDB();
  console.log("[WORKER] Connected to MongoDB. Scheduling jobs in Asia/Kolkata...");

  // 1. Email Outbox processor: every 1 minute
  cron.schedule(
    "* * * * *",
    async () => {
      try {
        const stats = await runOutboxProcessor({ limit: 25 });
        if (stats.picked > 0) {
          console.log("[WORKER:OUTBOX]", stats);
        }
      } catch (err) {
        console.error("[WORKER:OUTBOX_ERR]", err?.message);
      }
    },
    { timezone: IST_TIMEZONE }
  );

  // 2. Daily Rent Reminders & Reservation Expiry: 09:00 AM IST every day
  cron.schedule(
    "0 9 * * *",
    async () => {
      try {
        const res = await runDailyRentReminders();
        console.log("[WORKER:DAILY_REMINDERS]", res);
      } catch (err) {
        console.error("[WORKER:DAILY_REMINDERS_ERR]", err?.message);
      }
    },
    { timezone: IST_TIMEZONE }
  );

  // 3. Weekly Encrypted Database Backup: Every Sunday at 02:00 AM IST
  cron.schedule(
    "0 2 * * 0",
    async () => {
      try {
        const res = await runWeeklyEncryptedBackup();
        console.log("[WORKER:WEEKLY_BACKUP]", res);
      } catch (err) {
        console.error("[WORKER:WEEKLY_BACKUP_ERR]", err?.message);
      }
    },
    { timezone: IST_TIMEZONE }
  );

  // 4. Month-End Archival & 4-Sheet Excel Export: 11:50 PM IST on final day of month
  cron.schedule(
    "50 23 28-31 * *",
    async () => {
      if (!isLastDayOfMonthIst(new Date())) return;
      try {
        const res = await runMonthEndArchival();
        console.log("[WORKER:MONTH_END_ARCHIVAL]", res);
      } catch (err) {
        console.error("[WORKER:MONTH_END_ARCHIVAL_ERR]", err?.message);
      }
    },
    { timezone: IST_TIMEZONE }
  );

  // 5. Soft-deleted account auto-purge: every 15 minutes (48-hour recovery window)
  cron.schedule(
    "*/15 * * * *",
    async () => {
      try {
        const res = await runAccountAutoPurge();
        if (!res.skipped && (res.result?.found || 0) > 0) {
          console.log("[WORKER:ACCOUNT_PURGE]", res.result);
        }
      } catch (err) {
        console.error("[WORKER:ACCOUNT_PURGE_ERR]", err?.message);
      }
    },
    { timezone: IST_TIMEZONE }
  );
}

startWorker().catch((err) => {
  console.error("[WORKER_FATAL]", err);
  process.exit(1);
});
