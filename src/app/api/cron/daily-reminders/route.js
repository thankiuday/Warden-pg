import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCronAuthorized } from "@/lib/cronAuth.js";
import { runDailyRentReminders } from "../../../../../worker/jobs/dailyReminders.js";
import { runOutboxProcessor } from "../../../../../worker/jobs/outboxProcessor.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  try {
    assertCronAuthorized(request);
    const reminderRes = await runDailyRentReminders();
    // Deliver newly queued rent invoices immediately on serverless (where no daemon runs)
    const outboxRes = await runOutboxProcessor({ limit: 50 });
    return okResponse(
      { reminders: reminderRes, outbox: outboxRes },
      "Daily reminders executed"
    );
  } catch (err) {
    return handleApiError(err);
  }
}
