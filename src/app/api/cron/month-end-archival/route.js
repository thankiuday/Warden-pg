import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCronAuthorized } from "@/lib/cronAuth.js";
import { isCloudinaryConfigured } from "@/lib/cloudinary.js";
import { isLastDayOfMonthIst } from "@/lib/ist.js";
import { runMonthEndArchival } from "../../../../../worker/jobs/monthEndArchival.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  try {
    assertCronAuthorized(request);
    if (!isLastDayOfMonthIst(new Date())) {
      return okResponse(
        { skipped: true, reason: "NOT_LAST_DAY_OF_MONTH_IST" },
        "Skipped: not the last day of the month (IST)"
      );
    }
    if (!isCloudinaryConfigured()) {
      return okResponse(
        { skipped: true, reason: "CLOUDINARY_NOT_CONFIGURED" },
        "Skipped: Cloudinary credentials are not configured"
      );
    }
    const result = await runMonthEndArchival();
    return okResponse(result, "Month-end archival completed");
  } catch (err) {
    return handleApiError(err);
  }
}
