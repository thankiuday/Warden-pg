import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { renderEmailTemplate, sendMailNow } from "@/lib/mailer.js";
import { checkRateLimit } from "@/lib/rateLimit.js";
import { requireRole } from "@/lib/rbac.js";
import { getOrCreatePgSettings } from "@/lib/services/settingsService.js";
import { formatDateTimeIST } from "@/lib/ist.js";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const rate = checkRateLimit(`smtp-test:${actor._id}`, { maxRequests: 3, windowMs: 60_000 });
    if (!rate.allowed) {
      throw new AppError(
        `Too many test emails sent. Please wait ${rate.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }
    const body = await request.json().catch(() => ({}));
    const settings = await getOrCreatePgSettings();

    const to = String(body.to || actor.email || settings.contactEmail || "").trim().toLowerCase();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      throw new AppError(
        "Enter a valid recipient email address to send a test email.",
        400,
        "VALIDATION_ERROR"
      );
    }

    const rendered = renderEmailTemplate("SMTP_TEST", {
      pgName: settings.pgName,
      sentAt: formatDateTimeIST(new Date()),
    });

    try {
      await sendMailNow({
        to,
        subject: `${settings.pgName} — SMTP Test Email`,
        text: rendered.text,
        html: rendered.html,
        replyTo: settings.contactEmail || undefined,
      });
    } catch (err) {
      console.error("[SMTP_TEST_ERROR]", err?.message);
      throw new AppError(
        "SMTP send failed. Check SMTP host, port, user, and app password in .env.local.",
        502,
        "SMTP_ERROR"
      );
    }

    await recordAuditLog({
      actor,
      action: "SMTP_TEST_SENT",
      entityType: "PgSettings",
      summary: `Sent SMTP test email to ${to}`,
      request,
    });

    return okResponse({ to }, `Test email sent to ${to}`);
  } catch (err) {
    return handleApiError(err);
  }
}
