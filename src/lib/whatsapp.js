/**
 * Pure client/server-safe WhatsApp deep-link builders (zero external API cost).
 */
export function buildWhatsappUrl(phone, message) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  const e164 = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${e164}?text=${encodeURIComponent(String(message || "").trim())}`;
}

export function buildRentReminderWhatsappUrl({
  phone,
  tenantName,
  amountFormatted,
  billingMonth,
  dueDateText,
  pgName = "Warden PG",
}) {
  const msg = `Hi ${tenantName || "there"}, this is a friendly reminder from ${pgName}: your rent due for ${billingMonth} is ${amountFormatted}${dueDateText ? ` (due ${dueDateText})` : ""}. Please pay via the Warden PG portal and upload your proof.`;
  return buildWhatsappUrl(phone, msg);
}

export function buildAcBillWhatsappUrl({
  phone,
  tenantName,
  roomNumber,
  periodLabel,
  amountFormatted,
  pgName = "Warden PG",
}) {
  const msg = `Hi ${tenantName || "there"}, your AC electricity bill share for Room ${roomNumber} (${periodLabel}) at ${pgName} is ${amountFormatted}. Please pay via the Warden PG portal under Payments > AC Bills.`;
  return buildWhatsappUrl(phone, msg);
}

export function buildReceiptShareWhatsappUrl({
  phone,
  tenantName,
  amountFormatted,
  receiptNumber,
  label = "Payment",
  pgName = "Warden PG",
}) {
  const msg = `Hi ${tenantName || "there"}, thank you! Your ${label} of ${amountFormatted} at ${pgName} has been approved. Receipt No: ${receiptNumber}.`;
  return buildWhatsappUrl(phone, msg);
}

export function buildLeaveAckWhatsappUrl({
  phone,
  tenantName,
  checkoutDateText,
  statusText,
  pgName = "Warden PG",
}) {
  const msg = `Hi ${tenantName || "there"}, your leave notice at ${pgName} for checkout on ${checkoutDateText} has been ${statusText}. Please contact the Warden to plan your handover checklist.`;
  return buildWhatsappUrl(phone, msg);
}
