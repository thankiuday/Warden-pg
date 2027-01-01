import { connectDB } from "../../src/lib/db.js";
import { evaluateSubscriptionStatus } from "../../src/lib/billing.js";
import {
  diffIstDaysInclusive,
  formatDateDDMMMYYYY,
  getIstCalendarParts,
  istDateToUtcStart,
} from "../../src/lib/ist.js";
import { formatINR } from "../../src/lib/money.js";
import { getOrCreatePgSettings } from "../../src/lib/services/settingsService.js";
import { generateDueRenewalCycles } from "../../src/lib/services/renewalService.js";
import { queueRentInvoiceEmail } from "../../src/lib/services/rentEmailService.js";
import { notifyRoles, notifyUser } from "../../src/lib/services/notificationService.js";
import {
  BuildingUtilityBill,
  MeterReading,
  Notification,
  PaymentClaim,
  PaymentReceiver,
  RoomBed,
  Subscription,
  User,
} from "../../src/models/index.js";
import { withJobLock } from "./jobLock.js";

const MAX_OVERDUE_EMAILS_PER_CYCLE = 4;

/**
 * Daily 9:00 AM IST job:
 * 1. Auto-generate due renewal billing cycles (catch-up loop so zero months are ever missed).
 * 2. Expire stale bed reservations.
 * 3. Evaluate open subscriptions and send smart 3-stage rent emails:
 *    - NEW_BILL on cycleStart day
 *    - DUE_SOON 1 day before dueDate (when graceDays >= 2)
 *    - OVERDUE after dueDate, repeating every `overdueRepeatDays` (max 4 per cycle)
 *    Reminders pause automatically while a PENDING payment claim exists.
 */
export async function runDailyRentReminders({ now = new Date(), force = false } = {}) {
  await connectDB();
  const nowParts = getIstCalendarParts(now);
  const dateKey = nowParts.dateKey;
  const todayStart = istDateToUtcStart(nowParts.year, nowParts.month, nowParts.day);

  return withJobLock(
    { jobName: "daily-rent-reminders", runKey: `daily-reminders:${dateKey}`, force },
    async () => {
      const settings = await getOrCreatePgSettings();
      const overdueRepeatDays = Math.max(1, Number(settings.overdueRepeatDays || 3));
      const graceDays = Math.max(0, Number(settings.paymentGraceDays ?? 5));

      // 1. Auto-generate any due renewal cycles first
      const { createdCount: renewalsCreated } = await generateDueRenewalCycles({ now });

      // 2. Expire overdue reservations
      const expiredBeds = await RoomBed.updateMany(
        {
          status: "RESERVED",
          currentTenantId: null,
          reservationExpiresAt: { $lt: now },
        },
        {
          $set: {
            status: "VACANT",
            reservedForName: "",
            reservedForPhone: "",
            reservedAdvanceAmount: 0,
            reservedAt: null,
            expectedCheckInDate: null,
            reservationExpiresAt: null,
            reservationNotes: "Auto-expired",
          },
        }
      );

      // 3. Evaluate open subscriptions & send staged emails
      const openSubs = await Subscription.find({ status: { $ne: "CLOSED" } });
      const activeReceivers = await PaymentReceiver.find({ isActive: true }).lean();

      let evaluated = 0;
      let remindersQueued = 0;
      let skippedPendingClaim = 0;
      let skippedNoEmail = 0;

      for (const sub of openSubs) {
        evaluated += 1;
        const evalRes = evaluateSubscriptionStatus(
          sub,
          now,
          settings.reminderDaysBeforeDue
        );

        if (evalRes.status !== sub.status || evalRes.totalAmount !== sub.totalAmount) {
          sub.totalAmount = evalRes.totalAmount;
          sub.status = evalRes.status;
          await sub.save();
        }

        if (evalRes.outstanding <= 0) continue;

        // Pause reminders while a verification claim is PENDING for this subscription
        const pendingClaim = await PaymentClaim.findOne({
          subscriptionId: sub._id,
          status: "PENDING",
        }).lean();

        if (pendingClaim) {
          skippedPendingClaim += 1;
          continue;
        }

        // Prevent duplicate reminder on the same IST date
        if (
          sub.lastReminderSentAt &&
          getIstCalendarParts(sub.lastReminderSentAt).dateKey === dateKey
        ) {
          continue;
        }

        const startParts = getIstCalendarParts(sub.cycleStart);
        const dueParts = getIstCalendarParts(sub.dueDate);
        const dueStart = istDateToUtcStart(dueParts.year, dueParts.month, dueParts.day);
        const daysSinceLastReminder = sub.lastReminderSentAt
          ? diffIstDaysInclusive(sub.lastReminderSentAt, now) - 1
          : Infinity;
        const daysUntilDue = diffIstDaysInclusive(todayStart, dueStart) - 1;

        let stage = null;
        if (startParts.dateKey === dateKey) {
          stage = "NEW_BILL";
        } else if (graceDays >= 2 && daysUntilDue === 1) {
          stage = "DUE_SOON";
        } else if (evalRes.status === "OVERDUE") {
          const sentCount = Number(sub.reminderCount || 0);
          if (
            sentCount < MAX_OVERDUE_EMAILS_PER_CYCLE + 2 &&
            daysSinceLastReminder >= overdueRepeatDays
          ) {
            stage = "OVERDUE";
          }
        }

        if (!stage) continue;

        const tenant = await User.findById(sub.tenantId).lean();
        if (!tenant || tenant.status !== "ACTIVE" || tenant.isDeleted) continue;

        const stageTitle =
          stage === "OVERDUE"
            ? `Rent Overdue — ${formatINR(evalRes.outstanding)}`
            : stage === "NEW_BILL"
              ? `New Rent Bill — ${formatINR(evalRes.outstanding)}`
              : `Rent Due Tomorrow — ${formatINR(evalRes.outstanding)}`;

        await notifyUser({
          userId: tenant._id,
          title: stageTitle,
          message: `Billing cycle ${sub.billingMonth} (${formatDateDDMMMYYYY(sub.cycleStart)} – ${formatDateDDMMMYYYY(sub.cycleEnd)}). Due date: ${formatDateDDMMMYYYY(sub.dueDate)}.`,
          category: "REMINDER",
          relatedEntityType: "Subscription",
          relatedEntityId: sub._id,
          actionUrl: "/tenant/payments",
        });

        if (settings.emailNotificationsEnabled) {
          if (!tenant.email) {
            skippedNoEmail += 1;
          } else {
            await queueRentInvoiceEmail({
              subscription: sub,
              tenant,
              settings,
              activeReceivers,
              stage,
              dateKey,
              manual: false,
            });
          }
        }

        sub.lastReminderSentAt = now;
        sub.reminderCount = Number(sub.reminderCount || 0) + 1;
        await sub.save();
        remindersQueued += 1;
      }

      // 4. Gentle reminders for unpaid AC room bills (3+ days since approval, repeat every 3 days)
      let acRemindersSent = 0;
      const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
      const openAcReadings = await MeterReading.find({
        status: { $in: ["SENT", "PARTIALLY_PAID"] },
        approvedAt: { $lte: threeDaysAgo },
      }).lean();

      for (const reading of openAcReadings) {
        const periodText = reading.periodLabel || reading.billingMonth;
        for (const alloc of reading.allocations || []) {
          if ((alloc.status || "UNPAID") !== "UNPAID" || Number(alloc.amountPaise || 0) <= 0) {
            continue;
          }
          const recentNudge = await Notification.exists({
            userId: alloc.tenantId,
            relatedEntityType: "MeterReading",
            relatedEntityId: String(reading._id),
            createdAt: { $gte: threeDaysAgo },
          });
          if (recentNudge) continue;

          await notifyUser({
            userId: alloc.tenantId,
            title: `AC Bill Reminder — Room ${reading.roomNumber}`,
            message: `Your AC electricity share of ${formatINR(alloc.amountPaise)} for ${periodText} is still unpaid. Tap to pay your share or cover the full room bill.`,
            category: "REMINDER",
            relatedEntityType: "MeterReading",
            relatedEntityId: reading._id,
            actionUrl: "/tenant/payments?tab=ac-bills",
          });
          acRemindersSent += 1;
        }
      }

      // 5. Alert Owner & Warden about building DISCOM bills due within 3 days or overdue
      let utilityAlertsSent = 0;
      const threeDaysAhead = new Date(todayStart.getTime() + 3 * 24 * 60 * 60 * 1000);
      const dueUtilityBills = await BuildingUtilityBill.find({
        status: "UNPAID",
        dueDate: { $ne: null, $lte: threeDaysAhead },
      }).lean();

      for (const bill of dueUtilityBills) {
        const overdue = bill.dueDate < todayStart;
        await notifyRoles({
          roles: ["OWNER", "WARDEN"],
          buildingId: bill.buildingId,
          title: overdue
            ? `Building Electricity Bill Overdue — ${bill.buildingName}`
            : `Building Electricity Bill Due Soon — ${bill.buildingName}`,
          message: `${bill.periodLabel} bill of ${formatINR(bill.billAmountPaise)} due ${formatDateDDMMMYYYY(bill.dueDate)} is still unpaid.`,
          category: "REMINDER",
          relatedEntityType: "BuildingUtilityBill",
          relatedEntityId: bill._id,
          actionUrl: "/owner/electricity?tab=utility",
        });
        utilityAlertsSent += 1;
      }

      return {
        dateKey,
        renewalsCreated,
        expiredReservations: expiredBeds.modifiedCount || 0,
        evaluated,
        remindersQueued,
        acRemindersSent,
        utilityAlertsSent,
        skippedPendingClaim,
        skippedNoEmail,
      };
    }
  );
}
