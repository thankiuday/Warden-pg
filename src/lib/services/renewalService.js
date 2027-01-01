import { calculateNextBillingCycle, evaluateSubscriptionStatus } from "../billing.js";
import { getIstCalendarParts, istDateToUtcStart } from "../ist.js";
import { getOrCreatePgSettings } from "./settingsService.js";
import { Subscription, User } from "../../models/index.js";

const MAX_CATCHUP_CYCLES_PER_TENANT = 24;

/**
 * Generate all due renewal billing cycles for active, non-deleted tenants up to `now` (IST).
 * - Uses a catch-up loop so missed days/months (e.g., server downtime) never skip a cycle.
 * - Preserves buildingId, buildingName, and roomId snapshots for multi-building reports.
 * - Idempotent: checks existing { tenantId, cycleStart } before creating.
 */
export async function generateDueRenewalCycles({ now = new Date() } = {}) {
  const settings = await getOrCreatePgSettings();
  const graceDays = Number(settings.paymentGraceDays ?? 5);

  const nowParts = getIstCalendarParts(now);
  const todayStart = istDateToUtcStart(nowParts.year, nowParts.month, nowParts.day);

  const activeTenants = await User.find({
    role: "TENANT",
    status: "ACTIVE",
    isDeleted: { $ne: true },
  }).lean();

  let createdCount = 0;
  const createdSubscriptions = [];

  for (const tenant of activeTenants) {
    let latest = await Subscription.findOne({ tenantId: tenant._id })
      .sort({ cycleEnd: -1 })
      .lean();

    if (!latest) continue;

    const joinDay = tenant.joiningDate
      ? getIstCalendarParts(tenant.joiningDate).day
      : getIstCalendarParts(latest.cycleStart).day;

    const cycleType =
      tenant.billingCycleType || settings.defaultBillingCycleType || "ROLLING_ANNIVERSARY";

    let iterations = 0;
    while (iterations < MAX_CATCHUP_CYCLES_PER_TENANT) {
      const latestEndParts = getIstCalendarParts(latest.cycleEnd);
      const latestEndStart = istDateToUtcStart(
        latestEndParts.year,
        latestEndParts.month,
        latestEndParts.day
      );

      // Generate next cycle once today is strictly after previous cycleEnd
      if (todayStart.getTime() <= latestEndStart.getTime()) {
        break;
      }

      iterations += 1;

      const nextCycle = calculateNextBillingCycle({
        previousCycleEnd: latest.cycleEnd,
        monthlyRentPaise: Number(tenant.monthlyRent || 0),
        billingCycleType: cycleType,
        fixedBillingDay: settings.fixedBillingDay,
        anniversaryDay: joinDay,
        graceDays,
      });

      const exists = await Subscription.findOne({
        tenantId: tenant._id,
        cycleStart: nextCycle.cycleStart,
      }).lean();

      if (exists) {
        latest = exists;
        continue;
      }

      let sub;
      try {
        sub = await Subscription.create({
          tenantId: tenant._id,
          stayId: latest.stayId || null,
          buildingId: tenant.currentBuildingId || latest.buildingId || null,
          buildingName: tenant.buildingName || latest.buildingName || "",
          roomId: tenant.currentRoomId || latest.roomId || null,
          roomNumber: tenant.roomNumber || latest.roomNumber || "",
          bedNumber: tenant.bedNumber || latest.bedNumber || "",
          ...nextCycle,
          totalAmount: nextCycle.baseRent,
          paidAmount: 0,
          status: nextCycle.baseRent === 0 ? "CLOSED" : "ACTIVE",
        });
      } catch (err) {
        if (err?.code === 11000) {
          const dup = await Subscription.findOne({
            tenantId: tenant._id,
            cycleStart: nextCycle.cycleStart,
          }).lean();
          if (dup) {
            latest = dup;
            continue;
          }
        }
        throw err;
      }

      const evalRes = evaluateSubscriptionStatus(sub, now, settings.reminderDaysBeforeDue);
      if (evalRes.status !== sub.status || evalRes.totalAmount !== sub.totalAmount) {
        sub.totalAmount = evalRes.totalAmount;
        sub.status = evalRes.status;
        await sub.save();
      }

      latest = sub.toObject();
      createdCount += 1;
      createdSubscriptions.push(latest);
    }
  }

  return {
    createdCount,
    createdSubscriptions,
  };
}
