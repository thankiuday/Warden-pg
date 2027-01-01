import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import {
  hashSecret,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
} from "@/lib/auth.js";
import { calculateInitialBillingCycle, evaluateSubscriptionStatus } from "@/lib/billing.js";
import { istDateToUtcStart } from "@/lib/ist.js";
import { renderEmailTemplate } from "@/lib/mailer.js";
import { generateDueRenewalCycles } from "@/lib/services/renewalService.js";
import { runDailyRentReminders } from "../worker/jobs/dailyReminders.js";
import { POST as sendRentRoute } from "@/app/api/emails/send-rent/route.js";
import { GET as outboxGetRoute } from "@/app/api/emails/outbox/route.js";
import { POST as outboxRetryRoute } from "@/app/api/emails/outbox/[id]/retry/route.js";
import {
  Building,
  NotificationOutbox,
  PaymentClaim,
  PaymentReceiver,
  PgSettings,
  Session,
  Subscription,
  User,
} from "@/models/index.js";

async function makeCookie(user) {
  const jti = `re-jti-${user._id}-${Math.random().toString(36).slice(2, 8)}`;
  await Session.create({
    jti,
    userId: user._id,
    role: user.role,
    expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
  });
  const token = await signSessionToken({
    userId: user._id,
    role: user.role,
    jti,
    tokenVersion: user.tokenVersion || 1,
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe("Automated Rent Emails, Grace Days & Catch-Up Renewals", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("applies 5-day grace period on ROLLING_ANNIVERSARY cycle without premature OVERDUE", () => {
    const c1 = calculateInitialBillingCycle({
      joiningDate: "2026-01-15",
      monthlyRentPaise: 1000000,
      billingCycleType: "ROLLING_ANNIVERSARY",
      graceDays: 5,
    });
    expect(c1.billingMonth).toBe("2026-01");
    expect(c1.baseRent).toBe(1000000);

    // Day 5 (20 Jan): still ACTIVE (inside grace period)
    const onDueDay = evaluateSubscriptionStatus(
      { ...c1, totalAmount: c1.baseRent, paidAmount: 0 },
      istDateToUtcStart(2026, 1, 20),
      3
    );
    expect(onDueDay.status).toBe("ACTIVE");

    // Day 6 (21 Jan): OVERDUE
    const afterGrace = evaluateSubscriptionStatus(
      { ...c1, totalAmount: c1.baseRent, paidAmount: 0 },
      istDateToUtcStart(2026, 1, 21),
      3
    );
    expect(afterGrace.status).toBe("OVERDUE");
  });

  it("catches up multiple missed rolling cycles with building metadata and stays idempotent", async () => {
    await PgSettings.create({
      singletonKey: "DEFAULT",
      pgName: "Sunrise PG",
      defaultBillingCycleType: "ROLLING_ANNIVERSARY",
      paymentGraceDays: 5,
    });
    const bld = await Building.create({ name: "Sunrise Block A", code: "SBA", totalFloors: 2 });
    const tenant = await User.create({
      name: "Ravi Kumar",
      phone: "9876520001",
      email: "ravi@example.com",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
      joiningDate: istDateToUtcStart(2026, 1, 15),
      monthlyRent: 1000000,
      billingCycleType: "ROLLING_ANNIVERSARY",
      currentBuildingId: bld._id,
      buildingName: bld.name,
      roomNumber: "101",
      bedNumber: "A",
    });

    const initial = calculateInitialBillingCycle({
      joiningDate: "2026-01-15",
      monthlyRentPaise: 1000000,
      billingCycleType: "ROLLING_ANNIVERSARY",
      graceDays: 5,
    });
    await Subscription.create({
      tenantId: tenant._id,
      buildingId: bld._id,
      buildingName: bld.name,
      roomNumber: "101",
      bedNumber: "A",
      ...initial,
      totalAmount: initial.baseRent,
      paidAmount: 0,
      status: "ACTIVE",
    });

    // Simulate server coming back on 20 Mar 2026 (Feb 15 and Mar 15 both missed!)
    const res1 = await generateDueRenewalCycles({ now: istDateToUtcStart(2026, 3, 20) });
    expect(res1.createdCount).toBe(2);

    const allSubs = await Subscription.find({ tenantId: tenant._id }).sort({ cycleStart: 1 }).lean();
    expect(allSubs).toHaveLength(3);
    expect(allSubs[1].billingMonth).toBe("2026-02");
    expect(allSubs[1].buildingName).toBe("Sunrise Block A");
    expect(allSubs[2].billingMonth).toBe("2026-03");

    // Re-run is completely idempotent
    const res2 = await generateDueRenewalCycles({ now: istDateToUtcStart(2026, 3, 20) });
    expect(res2.createdCount).toBe(0);
  });

  it("queues NEW_BILL email on renewal date, pauses on pending claim, and escapes HTML safely", async () => {
    await PgSettings.create({
      singletonKey: "DEFAULT",
      pgName: "Sunrise & Co <PG>",
      contactPhone: "9876500000",
      contactEmail: "owner@example.com",
      defaultBillingCycleType: "ROLLING_ANNIVERSARY",
      paymentGraceDays: 5,
      overdueRepeatDays: 3,
      emailNotificationsEnabled: true,
    });
    await PaymentReceiver.create({
      role: "OWNER",
      receiverName: "Owner Name",
      upiId: "owner@okaxis",
      isActive: true,
    });
    const bld = await Building.create({ name: "Sunrise Block A", code: "SBA", totalFloors: 2 });
    const tenant = await User.create({
      name: "Ravi <Test>",
      phone: "9876520011",
      email: "ravi@example.com",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
      joiningDate: istDateToUtcStart(2026, 1, 1),
      monthlyRent: 850000,
      billingCycleType: "ROLLING_ANNIVERSARY",
      currentBuildingId: bld._id,
      buildingName: bld.name,
      roomNumber: "102",
      bedNumber: "A",
    });
    const c1 = calculateInitialBillingCycle({
      joiningDate: "2026-01-01",
      monthlyRentPaise: 850000,
      billingCycleType: "ROLLING_ANNIVERSARY",
      graceDays: 5,
    });
    await Subscription.create({
      tenantId: tenant._id,
      buildingId: bld._id,
      buildingName: bld.name,
      roomNumber: "102",
      bedNumber: "A",
      ...c1,
      totalAmount: c1.baseRent,
      paidAmount: c1.baseRent,
      status: "CLOSED",
    });

    // Run daily job on 1 Feb 2026 -> creates Feb cycle & queues NEW_BILL email
    const jobRes = await runDailyRentReminders({ now: istDateToUtcStart(2026, 2, 1), force: true });
    expect(jobRes.result.renewalsCreated).toBe(1);
    expect(jobRes.result.remindersQueued).toBe(1);

    const outbox = await NotificationOutbox.find({ recipientEmail: "ravi@example.com" }).lean();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].template).toBe("RENT_INVOICE");
    expect(outbox[0].payload.stage).toBe("NEW_BILL");

    const rendered = renderEmailTemplate(outbox[0].template, outbox[0].payload);
    expect(rendered.html).toContain("owner@okaxis");
    expect(rendered.html).toContain("Ravi &lt;Test&gt;");
    expect(rendered.html).not.toContain("<Test>");

    // Upload pending claim -> DUE_SOON email on 5 Feb is paused
    const febSub = await Subscription.findOne({ tenantId: tenant._id, billingMonth: "2026-02" });
    await PaymentClaim.create({
      subscriptionId: febSub._id,
      tenantId: tenant._id,
      tenantName: tenant.name,
      roomNumber: "102",
      bedNumber: "A",
      billingMonth: "2026-02",
      amountPaid: 850000,
      paidTo: "OWNER",
      utrNumber: "123456789012",
      status: "PENDING",
    });
    const dueSoonJob = await runDailyRentReminders({ now: istDateToUtcStart(2026, 2, 5), force: true });
    expect(dueSoonJob.result.skippedPendingClaim).toBe(1);
    expect(await NotificationOutbox.countDocuments({ recipientEmail: "ravi@example.com" })).toBe(1);
  });

  it("supports Owner manual send-rent, outbox listing, and retrying failed emails", async () => {
    const owner = await User.create({
      name: "Owner",
      phone: "9876520021",
      email: "owner@example.com",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    const tenant = await User.create({
      name: "Amit",
      phone: "9876520022",
      email: "amit@example.com",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
      roomNumber: "201",
      bedNumber: "B",
      monthlyRent: 900000,
    });
    const c1 = calculateInitialBillingCycle({
      joiningDate: "2026-02-01",
      monthlyRentPaise: 900000,
      billingCycleType: "ROLLING_ANNIVERSARY",
      graceDays: 5,
    });
    const sub = await Subscription.create({
      tenantId: tenant._id,
      roomNumber: "201",
      bedNumber: "B",
      ...c1,
      totalAmount: c1.baseRent,
      paidAmount: 0,
      status: "ACTIVE",
    });

    const cookie = await makeCookie(owner);
    const sendRes = await sendRentRoute(
      new NextRequest("http://localhost:3000/api/emails/send-rent", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ subscriptionId: String(sub._id) }),
      })
    );
    expect(sendRes.status).toBe(200);
    const { outboxId } = (await sendRes.json()).data;

    // Mark as FAILED and retry via API
    await NotificationOutbox.updateOne(
      { _id: outboxId },
      { $set: { status: "FAILED", retryCount: 2, lastError: "Temp SMTP error" } }
    );

    const listRes = await outboxGetRoute(
      new NextRequest("http://localhost:3000/api/emails/outbox?status=FAILED", {
        headers: { cookie },
      })
    );
    const listJson = await listRes.json();
    expect(listJson.data.logs).toHaveLength(1);
    expect(listJson.data.summary.FAILED).toBe(1);

    const retryRes = await outboxRetryRoute(
      new NextRequest(`http://localhost:3000/api/emails/outbox/${outboxId}/retry`, {
        method: "POST",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: outboxId }) }
    );
    expect(retryRes.status).toBe(200);
    const after = await NotificationOutbox.findById(outboxId).lean();
    expect(after.status).toBe("PENDING");
    expect(after.retryCount).toBe(0);
    expect(after.lastError).toBe("");
  });
});
