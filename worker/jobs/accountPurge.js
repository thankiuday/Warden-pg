import { connectDB } from "../../src/lib/db.js";
import { getIstCalendarParts } from "../../src/lib/ist.js";
import { purgeExpiredDeletedAccounts } from "../../src/lib/services/accountDeletionService.js";
import { withJobLock } from "./jobLock.js";

/**
 * Runs every 15 minutes: permanently deletes TENANT / WARDEN accounts whose
 * 48-hour soft-delete recovery window has expired.
 */
export async function runAccountAutoPurge({ now = new Date(), force = false } = {}) {
  await connectDB();
  const { dateKey } = getIstCalendarParts(now);
  const hour = String(now.getUTCHours()).padStart(2, "0");
  const quarter = Math.floor(now.getUTCMinutes() / 15);
  const runKey = `account-purge:${dateKey}:${hour}:q${quarter}`;

  return withJobLock(
    { jobName: "account-auto-purge", runKey, leaseMinutes: 10, force },
    async () => {
      return purgeExpiredDeletedAccounts({ now });
    }
  );
}
