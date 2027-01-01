import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCronAuthorized } from "@/lib/cronAuth.js";
import { runAccountAutoPurge } from "../../../../../worker/jobs/accountPurge.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  try {
    assertCronAuthorized(request);
    const result = await runAccountAutoPurge();
    return okResponse(result, "Account auto-purge check completed");
  } catch (err) {
    return handleApiError(err);
  }
}
