import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCronAuthorized } from "@/lib/cronAuth.js";
import { runOutboxProcessor } from "../../../../../worker/jobs/outboxProcessor.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  try {
    assertCronAuthorized(request);
    const stats = await runOutboxProcessor({ limit: 25 });
    return okResponse({ outbox: stats }, "Outbox processed");
  } catch (err) {
    return handleApiError(err);
  }
}
