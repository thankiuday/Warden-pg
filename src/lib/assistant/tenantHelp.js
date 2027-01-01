/**
 * Short, curated, tenant-only portal help guide for Wardoo AI.
 * NEVER import or read APP_DOCUMENTATION.md or owner/warden documentation.
 * Do not embed raw URLs here; UI navigation buttons are attached via server cards.
 */

export const HELP_TOPIC_LINKS = Object.freeze({
  payments: [
    { label: "Open Payments & UPI", href: "/tenant/payments" },
    { label: "Upload Payment Proof", href: "/tenant/payments?upload=1" },
  ],
  receipts: [
    { label: "View Approved Payments & Receipts", href: "/tenant/payments" },
  ],
  statement: [
    { label: "Open Financial Statement", href: "/tenant/statement" },
  ],
  tickets: [
    { label: "Open Helpdesk", href: "/tenant/helpdesk" },
  ],
  deposit: [
    { label: "View Deposit Summary", href: "/tenant/statement#deposit" },
  ],
  profile_pin: [
    { label: "Open Profile & KYC", href: "/tenant/profile" },
    { label: "Change Login PIN", href: "/tenant/profile#security-pin" },
  ],
  house_info: [
    { label: "House Info, Wi-Fi & Staff", href: "/tenant/contacts#house" },
  ],
  general: [
    { label: "Payments", href: "/tenant/payments" },
    { label: "Helpdesk", href: "/tenant/helpdesk" },
    { label: "Account", href: "/tenant/account" },
  ],
});

export function getTenantHelpContent(topic = "general", policy = {}) {
  const noticeDays =
    Number.isFinite(Number(policy.noticePeriodDays)) && Number(policy.noticePeriodDays) >= 0
      ? Number(policy.noticePeriodDays)
      : 30;
  const graceDays =
    Number.isFinite(Number(policy.paymentGraceDays)) && Number(policy.paymentGraceDays) >= 0
      ? Number(policy.paymentGraceDays)
      : 5;

  const guides = {
    payments: {
      topic: "payments",
      title: "How to Pay Rent & Upload Proof",
      steps: [
        "Open the Payments tab to see active Owner or Warden UPI QR options.",
        "Pay using GPay, PhonePe, Paytm, any UPI app, or by scanning the QR / copying the UPI ID.",
        "Tap Submit Payment Proof, pick your open billing period, select who you paid (Owner or Warden), enter the amount, and attach your payment screenshot.",
        "The 12-digit UTR number is optional when a screenshot is uploaded (unless PG policy requires a screenshot).",
        "Your balance updates only after staff verifies and approves your payment claim. Reminders pause while your claim is pending.",
      ],
      policyNotes: [
        `Standard grace period after cycle start is ${graceDays} days (exact due date appears on your dues card).`,
      ],
    },
    receipts: {
      topic: "receipts",
      title: "How to Get Verified Rent Receipts",
      steps: [
        "Rent receipts are available only for approved payment claims.",
        "Open Payments -> Submitted Proofs and tap Receipt next to any approved payment.",
        "You can print or save the receipt as PDF for personal or HRA records.",
      ],
      policyNotes: [],
    },
    statement: {
      topic: "statement",
      title: "How to View or Download Your Financial Statement",
      steps: [
        "Open the Statement page from Payments or Home.",
        "Filter entries by All, Rent Paid, Deposits, or Adjustments.",
        "Use CSV for spreadsheet format or Download Statement for a printable HTML copy.",
      ],
      policyNotes: [],
    },
    tickets: {
      topic: "tickets",
      title: "How to Raise, Reopen, or Escalate Complaints",
      steps: [
        "Open Helpdesk and tap Raise Complaint (or choose a quick category).",
        "Categories: Maintenance, Food/Mess, Billing Query, Leave Notice, or Private to Owner.",
        "Private to Owner tickets are confidential and strictly hidden from the Warden.",
        "You can also escalate an active non-private ticket confidentially to the Owner.",
        "If a resolved issue is not fixed, you can reopen it within 48 hours of resolution. After 48 hours, raise a new ticket.",
      ],
      policyNotes: [
        "Ticket reopen window: 48 hours after resolution.",
        `PG leave notice period: ${noticeDays} days before planned checkout.`,
      ],
    },
    deposit: {
      topic: "deposit",
      title: "How Security Deposits Work",
      steps: [
        "Your security deposit is tracked separately from monthly rent.",
        "If marked Pending Collection, contact the Warden or Owner after paying so they record the receipt.",
        "On checkout, any unpaid rent, electricity dues, approved damages, or notice penalty are settled against the deposit.",
        "If a net refund is due and not paid immediately at checkout, it shows as Refund Pending until the Owner completes payout.",
      ],
      policyNotes: [
        `Standard notice period policy is ${noticeDays} days.`,
      ],
    },
    profile_pin: {
      topic: "profile_pin",
      title: "Profile, KYC & Changing Your Login PIN",
      steps: [
        "Open Account -> Profile & KYC to update your email, occupation, guardian details, or permanent address.",
        "You can upload or replace your Govt ID document (PDF, JPG, or PNG). KYC files are encrypted and restricted strictly to you and the Owner.",
        "To change your 4-digit PIN, scroll to Change Login PIN on the Profile page. Changing your PIN signs out all other devices.",
        "Never share your PIN with anyone, including in this chat. If you forget your PIN, use Forgot PIN on the login screen (email code valid for 15 minutes) or ask staff for an in-person reset.",
      ],
      policyNotes: [
        "Email PIN recovery code validity: 15 minutes.",
      ],
    },
    house_info: {
      topic: "house_info",
      title: "House Info, Wi-Fi & Staff Contacts",
      steps: [
        "Open Account -> House & Staff to view your building address, Wi-Fi details, house rules, and notice period.",
        "Staff contacts show duty hours, live availability (Available / On Leave), and Call / WhatsApp buttons.",
        "For urgent safety or emergency situations, call 112 and contact the Warden immediately.",
      ],
      policyNotes: [
        `Notice period: ${noticeDays} days.`,
      ],
    },
    general: {
      topic: "general",
      title: "Using the Tenant Portal",
      steps: [
        "Home shows your rent due card, deposit summary, pinned notice, active tickets, and recent payment claims.",
        "Pay lets you pay via UPI QR, view billing cycles, submit payment proofs, and open approved receipts.",
        "Help lets you raise Maintenance, Food/Mess, Billing Query, Leave Notice, or Private to Owner tickets.",
        "Account links to Staff Directory, House Info & Wi-Fi, Financial Statement, Profile & KYC, and Change Login PIN.",
      ],
      policyNotes: [
        "You can reopen a resolved complaint within 48 hours.",
        `PG notice period is ${noticeDays} days.`,
      ],
    },
  };

  return {
    guide: guides[topic] || guides.general,
    links: HELP_TOPIC_LINKS[topic] || HELP_TOPIC_LINKS.general,
  };
}
