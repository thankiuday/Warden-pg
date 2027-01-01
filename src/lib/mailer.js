import nodemailer from "nodemailer";
import { getEnv } from "./env.js";
import { NotificationOutbox } from "../models/index.js";

function createTransporter() {
  const { smtp } = getEnv();
  if (!smtp.host || !smtp.user || !smtp.pass) {
    return null;
  }
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHttpUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "#";
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
  } catch {
    // fallback below
  }
  return "#";
}

function stripHeaderNewlines(value) {
  return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
}

export async function sendMailNow({ to, subject, html, text, replyTo }) {
  const transporter = createTransporter();
  if (!transporter) {
    throw new Error("SMTP is not configured in environment variables.");
  }
  const { smtp } = getEnv();
  return transporter.sendMail({
    from: smtp.from,
    to: stripHeaderNewlines(to),
    subject: stripHeaderNewlines(subject),
    text,
    html,
    ...(replyTo ? { replyTo: stripHeaderNewlines(replyTo) } : {}),
  });
}

/**
 * Queue an email safely in MongoDB NotificationOutbox so business operations never fail
 * when SMTP is temporarily offline or rate-limited.
 */
export async function enqueueEmailOutbox({
  recipientUserId = null,
  recipientEmail,
  template,
  subject,
  payload = {},
  relatedEntityType = "",
  relatedEntityId = "",
  idempotencyKey = undefined,
}) {
  if (!recipientEmail) return null;

  try {
    if (idempotencyKey) {
      const existing = await NotificationOutbox.findOne({ idempotencyKey }).lean();
      if (existing) return existing;
    }
    return await NotificationOutbox.create({
      recipientUserId,
      recipientEmail,
      channel: "EMAIL",
      template,
      subject,
      payload,
      relatedEntityType,
      relatedEntityId: String(relatedEntityId || ""),
      idempotencyKey,
      status: "PENDING",
      nextRetryAt: new Date(),
    });
  } catch (err) {
    if (err?.code === 11000) return null;
    console.error("[OUTBOX_ENQUEUE_ERROR]", err?.message);
    return null;
  }
}

export function renderEmailTemplate(template, payload = {}) {
  const pgName = payload.pgName || "Warden PG";
  const safePgName = escapeHtml(pgName);
  switch (template) {
    case "PIN_RECOVERY":
      return {
        text: `Your ${pgName} PIN recovery code is ${payload.code}. It expires in 15 minutes. Do not share this code with anyone.`,
        html: `<div style="font-family:Inter,sans-serif;max-width:520px;padding:20px;border:1px solid #e5e7eb;border-radius:12px;">
          <h2 style="color:#4F46E5;margin:0 0 12px;">${safePgName} — PIN Recovery</h2>
          <p>Use this 6-digit one-time verification code to reset your 4-digit PIN:</p>
          <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 20px;background:#F6F7F9;border-radius:10px;text-align:center;margin:16px 0;">${escapeHtml(payload.code)}</div>
          <p style="color:#6b7280;font-size:13px;">Valid for 15 minutes. If you did not request this, contact your PG Owner immediately.</p>
        </div>`,
      };
    case "RENT_REMINDER":
    case "RENT_INVOICE": {
      const stage = payload.stage || "DUE_SOON";
      const badgeColor =
        stage === "OVERDUE"
          ? "#E11D48"
          : stage === "NEW_BILL"
            ? "#4F46E5"
            : "#D97706";
      const badgeBg =
        stage === "OVERDUE"
          ? "#FFF1F2"
          : stage === "NEW_BILL"
            ? "#EEF2FF"
            : "#FFFBEB";
      const badgeLabel =
        payload.statusLabel ||
        (stage === "OVERDUE"
          ? "Overdue"
          : stage === "NEW_BILL"
            ? "New Rent Bill"
            : "Friendly Reminder");

      const buildingLine = payload.buildingName
        ? `${escapeHtml(payload.buildingName)} · Room ${escapeHtml(payload.roomNumber)}, Bed ${escapeHtml(payload.bedNumber)}`
        : `Room ${escapeHtml(payload.roomNumber)}, Bed ${escapeHtml(payload.bedNumber)}`;

      const lineItems = Array.isArray(payload.lineItems) ? payload.lineItems : [];
      const rowsHtml = lineItems
        .map(
          (item) => `<tr>
            <td style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:13px;color:#374151;">${escapeHtml(item.label)}</td>
            <td style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:13px;color:${item.tone === "credit" ? "#059669" : "#111827"};font-weight:600;text-align:right;white-space:nowrap;">${escapeHtml(item.amount)}</td>
          </tr>`
        )
        .join("");

      const receiversList = Array.isArray(payload.receivers) ? payload.receivers : [];
      const receiversHtml = receiversList.length
        ? `<div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:10px;padding:12px 14px;margin:16px 0;">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#6B7280;margin-bottom:6px;">Pay via UPI</div>
            ${receiversList
              .map(
                (r) => `<div style="font-size:13px;color:#111827;margin-bottom:4px;"><strong>${escapeHtml(r.role)}:</strong> ${escapeHtml(r.receiverName)} &mdash; <code style="background:#EEF2FF;color:#4338CA;padding:2px 6px;border-radius:4px;font-size:12px;">${escapeHtml(r.upiId)}</code></div>`
              )
              .join("")}
          </div>`
        : "";

      const periodText = payload.cycleRange || payload.billingMonth || "";
      const contactFooter = payload.contactPhone
        ? `Questions? Call or WhatsApp ${escapeHtml(payload.contactPhone)}.`
        : "Questions? Reach out to your PG Owner or Warden.";

      return {
        text: `Hi ${payload.tenantName}, your ${pgName} rent (${periodText}) of ${payload.amountFormatted} is ${badgeLabel}. Due date: ${payload.dueDate}. Pay & upload proof: ${payload.paymentUrl}`,
        html: `<!DOCTYPE html><html><body style="margin:0;padding:16px;background:#F3F4F6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,sans-serif;color:#111827;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#4F46E5;padding:20px 24px;color:#FFFFFF;">
                <div style="font-size:12px;opacity:0.85;letter-spacing:0.4px;text-transform:uppercase;">${escapeHtml(pgName)}</div>
                <div style="font-size:20px;font-weight:700;margin-top:4px;">Monthly Rent Statement</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:14px;">
                  <tr>
                    <td style="font-size:14px;color:#111827;">
                      Hi <strong>${escapeHtml(payload.tenantName)}</strong>,<br/>
                      <span style="font-size:12px;color:#6B7280;">${buildingLine}</span>
                    </td>
                    <td style="text-align:right;vertical-align:top;">
                      <span style="display:inline-block;background:${badgeBg};color:${badgeColor};border:1px solid ${badgeColor}33;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;">${escapeHtml(badgeLabel)}</span>
                    </td>
                  </tr>
                </table>

                <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:14px 16px;margin-bottom:16px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="font-size:12px;color:#6B7280;">Billing Period</td>
                      <td style="font-size:12px;color:#6B7280;text-align:right;">Due By</td>
                    </tr>
                    <tr>
                      <td style="font-size:13px;font-weight:700;color:#111827;padding-top:2px;">${escapeHtml(periodText)}</td>
                      <td style="font-size:13px;font-weight:700;color:${badgeColor};text-align:right;padding-top:2px;">${escapeHtml(payload.dueDate)}</td>
                    </tr>
                  </table>
                </div>

                ${
                  rowsHtml
                    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;">${rowsHtml}</table>`
                    : ""
                }

                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border-radius:10px;padding:12px 14px;margin-bottom:16px;">
                  <tr>
                    <td style="font-size:14px;font-weight:700;color:#111827;">Total Amount Due</td>
                    <td style="font-size:20px;font-weight:800;color:#111827;text-align:right;">${escapeHtml(payload.amountFormatted)}</td>
                  </tr>
                </table>

                ${receiversHtml}

                <div style="text-align:center;margin:20px 0 8px;">
                  <a href="${escapeHtml(sanitizeHttpUrl(payload.paymentUrl))}" style="display:inline-block;background:#4F46E5;color:#FFFFFF;padding:12px 24px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:700;">Pay &amp; Upload Proof</a>
                </div>

                <p style="font-size:11px;color:#6B7280;line-height:1.5;text-align:center;margin:16px 0 0;border-top:1px solid #F3F4F6;padding-top:12px;">
                  Already paid and uploaded your screenshot? Please ignore this message.<br/>
                  ${contactFooter}
                </p>
              </td>
            </tr>
          </table>
        </body></html>`,
      };
    }
    case "SMTP_TEST":
      return {
        text: `Test email from ${pgName}. Your SMTP settings are working properly!`,
        html: `<div style="font-family:Inter,sans-serif;max-width:520px;padding:24px;border:1px solid #E5E7EB;border-radius:14px;background:#FFFFFF;">
          <h2 style="color:#059669;margin:0 0 10px;">SMTP Email Check Successful</h2>
          <p style="font-size:14px;color:#111827;">Your email server for <strong>${escapeHtml(pgName)}</strong> is configured correctly and ready to send automated rent invoices and receipts.</p>
          <p style="font-size:12px;color:#6B7280;margin-top:14px;">Sent at: ${escapeHtml(payload.sentAt || new Date().toISOString())}</p>
        </div>`,
      };
    case "PAYMENT_APPROVED":
      return {
        text: `Payment Approved! ${payload.amountFormatted} (UTR: ${payload.utrNumber}) verified for ${payload.billingMonth}. Receipt: ${payload.receiptNumber}.`,
        html: `<div style="font-family:Inter,sans-serif;max-width:520px;padding:20px;border:1px solid #e5e7eb;border-radius:12px;">
          <h2 style="color:#047857;margin:0 0 12px;">Payment Verified</h2>
          <p>Hi ${escapeHtml(payload.tenantName)}, your payment of <strong>${escapeHtml(payload.amountFormatted)}</strong> (UTR: <code>${escapeHtml(payload.utrNumber)}</code>) has been approved.</p>
          <p>Receipt No: <strong>${escapeHtml(payload.receiptNumber)}</strong></p>
          <p>Remaining Due for ${escapeHtml(payload.billingMonth)}: <strong>${escapeHtml(payload.remainingFormatted)}</strong></p>
        </div>`,
      };
    case "PAYMENT_REJECTED":
      return {
        text: `Payment Claim Rejected for ${payload.billingMonth} (UTR: ${payload.utrNumber}). Reason: ${payload.reason}. Please submit a valid proof in the app.`,
        html: `<div style="font-family:Inter,sans-serif;max-width:520px;padding:20px;border:1px solid #e5e7eb;border-radius:12px;">
          <h2 style="color:#E11D48;margin:0 0 12px;">Payment Claim Rejected</h2>
          <p>Hi ${escapeHtml(payload.tenantName)}, your payment claim of <strong>${escapeHtml(payload.amountFormatted)}</strong> (UTR: <code>${escapeHtml(payload.utrNumber)}</code>) was rejected.</p>
          <p><strong>Reason:</strong> ${escapeHtml(payload.reason)}</p>
          <p>Please review and resubmit via the Payments tab.</p>
        </div>`,
      };
    case "WELCOME_TENANT": {
      const safeUrl = escapeHtml(sanitizeHttpUrl(payload.appUrl));
      return {
        text: `Welcome to ${pgName}, ${payload.tenantName}! Room ${payload.roomNumber}, Bed ${payload.bedNumber}. Log in with your 10-digit mobile number.`,
        html: `<div style="font-family:Inter,sans-serif;max-width:520px;padding:20px;border:1px solid #e5e7eb;border-radius:12px;">
          <h2 style="color:#4F46E5;margin:0 0 12px;">Welcome to ${safePgName}</h2>
          <p>Hi <strong>${escapeHtml(payload.tenantName)}</strong>,</p>
          <p>Your stay in <strong>Room ${escapeHtml(payload.roomNumber)}, Bed ${escapeHtml(payload.bedNumber)}</strong> is now active.</p>
          <p>Monthly Rent: <strong>${escapeHtml(payload.rentFormatted)}</strong> | First Due: <strong>${escapeHtml(payload.initialDueFormatted)}</strong></p>
          <p>Sign in with your mobile number at <a href="${safeUrl}">${safeUrl}</a>.</p>
        </div>`,
      };
    }
    default:
      return {
        text: payload.message || `${pgName} notification`,
        html: `<p>${escapeHtml(payload.message || `${pgName} notification`)}</p>`,
      };
  }
}

/**
 * Process pending/retryable email outbox entries with bounded exponential backoff.
 */
export async function processOutboxBatch({ limit = 25, sendFn = sendMailNow } = {}) {
  const now = new Date();
  const stats = { picked: 0, sent: 0, retried: 0, dead: 0 };

  for (let i = 0; i < limit; i += 1) {
    const item = await NotificationOutbox.findOneAndUpdate(
      {
        status: { $in: ["PENDING", "FAILED"] },
        nextRetryAt: { $lte: now },
      },
      { $set: { status: "PROCESSING" } },
      { sort: { nextRetryAt: 1 }, new: true }
    );

    if (!item) break;
    stats.picked += 1;

    try {
      const rendered = renderEmailTemplate(item.template, item.payload);
      await sendFn({
        to: item.recipientEmail,
        subject: item.subject || `${item.template} — Warden PG`,
        text: rendered.text,
        html: rendered.html,
        replyTo: item.payload?.replyTo || undefined,
      });

      item.status = "SENT";
      item.sentAt = new Date();
      item.lastError = "";
      if (item.template === "PIN_RECOVERY" && item.payload?.code) {
        item.payload = { ...item.payload, code: "[REDACTED]" };
      }
      await item.save();
      stats.sent += 1;

      if (sendFn === sendMailNow && i + 1 < limit) {
        await new Promise((r) => setTimeout(r, 250));
      }
    } catch (err) {
      const nextCount = Number(item.retryCount || 0) + 1;
      item.retryCount = nextCount;
      item.lastError = String(err?.message || "Email send failed").slice(0, 500);

      if (nextCount >= Number(item.maxRetries || 5)) {
        item.status = "DEAD";
        if (item.template === "PIN_RECOVERY" && item.payload?.code) {
          item.payload = { ...item.payload, code: "[REDACTED]" };
        }
        stats.dead += 1;
      } else {
        // Bounded exponential backoff: 2m, 4m, 8m, 16m, max 60m
        const backoffMinutes = Math.min(60, Math.pow(2, nextCount));
        item.status = "FAILED";
        item.nextRetryAt = new Date(Date.now() + backoffMinutes * 60 * 1000);
        stats.retried += 1;
      }
      await item.save();
    }
  }

  return stats;
}
