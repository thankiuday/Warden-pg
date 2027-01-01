import { formatDateDDMMMYYYY, getIstCalendarParts } from "../ist.js";
import { formatINR } from "../money.js";
import { enqueueEmailOutbox } from "../mailer.js";
import { getEnv } from "../env.js";

/**
 * Build an itemized invoice payload and queue a rent email in NotificationOutbox.
 * Shared by the daily 9:00 AM IST worker AND the Owner's manual "Send Email Now" button.
 */
export async function queueRentInvoiceEmail({
  subscription,
  tenant,
  settings,
  activeReceivers = [],
  stage = "NEW_BILL", // "NEW_BILL" | "DUE_SOON" | "OVERDUE"
  dateKey = getIstCalendarParts(new Date()).dateKey,
  manual = false,
}) {
  if (!tenant?.email) {
    return { queued: false, reason: "NO_EMAIL" };
  }

  const { appUrl } = getEnv();
  const baseRent = Number(subscription.baseRent || 0);
  const electricity = Number(subscription.electricityShare || 0);
  const arrears = Number(subscription.previousArrears || 0);
  const adjustments = Number(subscription.adjustments || 0);
  const paid = Number(subscription.paidAmount || 0);
  const total = Math.max(0, baseRent + electricity + arrears + adjustments);
  const outstanding = Math.max(0, total - paid);

  if (outstanding <= 0 && !manual) {
    return { queued: false, reason: "ALREADY_PAID" };
  }

  const lineItems = [{ label: "Monthly Room Rent", amount: formatINR(baseRent) }];
  if (electricity > 0) {
    lineItems.push({ label: "Electricity Share", amount: formatINR(electricity) });
  }
  if (arrears > 0) {
    lineItems.push({ label: "Previous Arrears", amount: formatINR(arrears) });
  }
  if (adjustments !== 0) {
    lineItems.push({
      label: adjustments < 0 ? "Advance / Discount" : "Other Adjustments",
      amount: formatINR(adjustments),
      tone: adjustments < 0 ? "credit" : undefined,
    });
  }
  if (paid > 0) {
    lineItems.push({
      label: "Paid So Far",
      amount: `-${formatINR(paid)}`,
      tone: "credit",
    });
  }

  const cycleRange = `${formatDateDDMMMYYYY(subscription.cycleStart)} – ${formatDateDDMMMYYYY(subscription.cycleEnd)}`;
  const pgName = subscription.buildingName || settings.pgName || "Warden PG";
  const dueDateStr = formatDateDDMMMYYYY(subscription.dueDate);

  const stageLabel =
    stage === "OVERDUE"
      ? "Overdue"
      : stage === "NEW_BILL"
        ? "New Rent Bill"
        : "Due Soon";

  const subject =
    stage === "OVERDUE"
      ? `${pgName}: Rent Overdue — ${formatINR(outstanding)} (Due ${dueDateStr})`
      : stage === "NEW_BILL"
        ? `${pgName}: Your Rent Bill for ${cycleRange} — ${formatINR(outstanding)}`
        : `${pgName}: Friendly Reminder — Rent Due ${dueDateStr} (${formatINR(outstanding)})`;

  const idempotencyKey = manual
    ? `rent-manual:${subscription._id}:${Date.now()}`
    : `rent:${subscription._id}:${stage}:${dateKey}`;

  const doc = await enqueueEmailOutbox({
    recipientUserId: tenant._id,
    recipientEmail: tenant.email,
    template: "RENT_INVOICE",
    subject,
    payload: {
      pgName,
      buildingName: subscription.buildingName || tenant.buildingName || "",
      tenantName: tenant.name,
      roomNumber: subscription.roomNumber || tenant.roomNumber || "-",
      bedNumber: subscription.bedNumber || tenant.bedNumber || "-",
      billingMonth: subscription.billingMonth,
      cycleRange,
      stage,
      statusLabel: stageLabel,
      amountFormatted: formatINR(outstanding),
      dueDate: dueDateStr,
      lineItems,
      receivers: activeReceivers.map((r) => ({
        role: r.role,
        receiverName: r.receiverName,
        upiId: r.upiId,
      })),
      paymentUrl: `${appUrl}/tenant/payments`,
      contactPhone: settings.contactPhone || "",
      replyTo: settings.contactEmail || undefined,
    },
    relatedEntityType: "Subscription",
    relatedEntityId: subscription._id,
    idempotencyKey,
  });

  return { queued: Boolean(doc), outbox: doc, stage, subject };
}
