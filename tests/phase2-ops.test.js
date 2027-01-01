import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth.js";
import {
  buildAcBillWhatsappUrl,
  buildLeaveAckWhatsappUrl,
  buildReceiptShareWhatsappUrl,
  buildRentReminderWhatsappUrl,
} from "@/lib/whatsapp.js";
import { POST as leavePost } from "@/app/api/leave-notices/route.js";
import { PATCH as leavePatch } from "@/app/api/leave-notices/[id]/route.js";
import { POST as directRentPost } from "@/app/api/claims/direct/route.js";
import { POST as reverseRentPost } from "@/app/api/claims/[id]/reverse/route.js";
import { POST as directAcPost } from "@/app/api/ac-bills/[id]/direct-pay/route.js";
import { POST as reverseAcPost } from "@/app/api/ac-bills/payments/[paymentId]/reverse/route.js";
import { POST as pushSubPost, DELETE as pushSubDel } from "@/app/api/push/subscribe/route.js";
import {
  Building,
  LedgerEntry,
  MeterReading,
  PgSettings,
  PushSubscription,
  Room,
  RoomBed,
  Session,
  Subscription,
  User,
} from "@/models/index.js";

async function createAuthedUser(overrides = {}) {
  const user = await User.create({
    name: "Test User",
    phone: `98765${Math.floor(10000 + Math.random() * 89999)}`,
    email: "",
    pinHash: hashSecret("4321"),
    role: "TENANT",
    status: "ACTIVE",
    ...overrides,
  });
  const jti = crypto.randomUUID();
  await Session.create({
    jti,
    userId: user._id,
    role: user.role,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
  const token = await signSessionToken({
    userId: user._id,
    role: user.role,
    jti,
    tokenVersion: user.tokenVersion || 1,
  });
  return { user, token };
}

function reqJson(url, { method = "POST", body, token } = {}) {
  const headers = {
    "content-type": "application/json",
    host: "localhost:3000",
    origin: "http://localhost:3000",
  };
  if (token) headers.cookie = `${SESSION_COOKIE_NAME}=${token}`;
  return new NextRequest(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Phase 2 Daily Ops", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    await PgSettings.create({
      singletonKey: "DEFAULT",
      pgName: "Phase2 PG",
      noticePeriodDays: 30,
    });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("handles Leave Notice lifecycle, short-notice detection, and RoomBed expectedVacantDate", async () => {
    const owner = await createAuthedUser({ role: "OWNER", phone: "9000030001" });
    const b = await Building.create({ name: "Sunrise", code: "SUN" });
    const room = await Room.create({
      buildingId: b._id,
      floor: 1,
      roomNumber: "101",
      roomType: "AC",
      sharingType: "DOUBLE",
      baseRent: 800000,
    });
    const bed = await RoomBed.create({
      buildingId: b._id,
      roomId: room._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "A",
      roomType: "AC",
      baseRent: 800000,
      status: "OCCUPIED",
    });
    const tenant = await createAuthedUser({
      name: "Ravi",
      phone: "9000030002",
      currentBuildingId: b._id,
      currentRoomId: room._id,
      currentBedId: bed._id,
      roomNumber: "101",
      bedNumber: "A",
    });
    await RoomBed.updateOne({ _id: bed._id }, { $set: { currentTenantId: tenant.user._id } });

    const tenDaysLater = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const createRes = await leavePost(
      reqJson("http://localhost:3000/api/leave-notices", {
        token: tenant.token,
        body: { intendedCheckoutDate: tenDaysLater, reason: "Job relocation" },
      })
    );
    expect(createRes.status).toBe(201);
    const notice = (await createRes.json()).data.notice;
    expect(notice.isShortNotice).toBe(true);
    expect(notice.shortNoticeDays).toBeGreaterThan(0);

    // Bed stays OCCUPIED with expectedVacantDate set
    const bedAfter = await RoomBed.findById(bed._id).lean();
    expect(bedAfter.status).toBe("OCCUPIED");
    expect(bedAfter.expectedVacantDate).toBeTruthy();

    // Owner acknowledges
    const ackRes = await leavePatch(
      reqJson(`http://localhost:3000/api/leave-notices/${notice._id}`, {
        method: "PATCH",
        token: owner.token,
        body: { action: "ACKNOWLEDGE", staffNote: "Noted" },
      }),
      { params: Promise.resolve({ id: notice._id }) }
    );
    expect(ackRes.status).toBe(200);
    expect((await ackRes.json()).data.notice.status).toBe("ACKNOWLEDGED");

    // Tenant withdraws -> clears bed expectedVacantDate
    const wRes = await leavePatch(
      reqJson(`http://localhost:3000/api/leave-notices/${notice._id}`, {
        method: "PATCH",
        token: tenant.token,
        body: { action: "WITHDRAW" },
      }),
      { params: Promise.resolve({ id: notice._id }) }
    );
    expect(wRes.status).toBe(200);
    expect((await RoomBed.findById(bed._id).lean()).expectedVacantDate).toBeNull();
  });

  it("supports Owner direct Cash payments and safe REVERSAL for both Rent and AC bills", async () => {
    const owner = await createAuthedUser({ role: "OWNER", phone: "9000040001" });
    const warden = await createAuthedUser({ role: "WARDEN", phone: "9000040002" });
    const tenant = await createAuthedUser({ name: "Suresh", phone: "9000040003" });

    const sub = await Subscription.create({
      tenantId: tenant.user._id,
      roomNumber: "101",
      bedNumber: "A",
      billingMonth: "2027-01",
      cycleStart: new Date("2027-01-01T00:00:00Z"),
      cycleEnd: new Date("2027-01-31T23:59:59Z"),
      dueDate: new Date("2027-01-05T23:59:59Z"),
      baseRent: 500000,
      totalAmount: 500000,
      paidAmount: 0,
      status: "ACTIVE",
    });

    // Warden blocked from direct rent entry
    const wDirect = await directRentPost(
      reqJson("http://localhost:3000/api/claims/direct", {
        token: warden.token,
        body: { subscriptionId: String(sub._id), amountRupees: 5000, paymentMode: "CASH" },
      })
    );
    expect(wDirect.status).toBe(403);

    // Owner records full Cash rent
    const dRent = await directRentPost(
      reqJson("http://localhost:3000/api/claims/direct", {
        token: owner.token,
        body: { subscriptionId: String(sub._id), amountRupees: 5000, paymentMode: "CASH" },
      })
    );
    expect(dRent.status).toBe(201);
    const rentClaimId = (await dRent.json()).data.claim._id;
    expect((await Subscription.findById(sub._id).lean()).status).toBe("CLOSED");

    // Owner reverses rent claim -> creates REVERSAL entry & re-opens subscription
    const revRent = await reverseRentPost(
      reqJson(`http://localhost:3000/api/claims/${rentClaimId}/reverse`, {
        token: owner.token,
        body: { reason: "Recorded against wrong tenant" },
      }),
      { params: Promise.resolve({ id: rentClaimId }) }
    );
    expect(revRent.status).toBe(200);
    expect((await Subscription.findById(sub._id).lean()).paidAmount).toBe(0);
    expect(await LedgerEntry.countDocuments({ type: "REVERSAL", amount: 500000 })).toBe(1);

    // Direct AC payment + reversal
    const reading = await MeterReading.create({
      roomNumber: "101",
      billingMonth: "2027-01",
      periodLabel: "Jan–Feb 2027",
      previousReading: 10,
      currentReading: 30,
      unitsConsumed: 20,
      freeUnitsApplied: 0,
      billableUnits: 20,
      ratePerUnitPaise: 1000,
      totalBillPaise: 20000,
      status: "SENT",
      recordedBy: owner.user._id,
      allocations: [
        { tenantId: tenant.user._id, tenantName: "Suresh", bedNumber: "A", shareRatio: 1, amountPaise: 20000, status: "UNPAID" },
      ],
    });

    const dAc = await directAcPost(
      reqJson(`http://localhost:3000/api/ac-bills/${reading._id}/direct-pay`, {
        token: owner.token,
        body: { paymentScope: "ALL_ROOMMATES", paymentMode: "CASH" },
      }),
      { params: Promise.resolve({ id: String(reading._id) }) }
    );
    expect(dAc.status).toBe(201);
    const acClaimId = (await dAc.json()).data.claim._id;
    expect((await MeterReading.findById(reading._id).lean()).status).toBe("PAID");

    const revAc = await reverseAcPost(
      reqJson(`http://localhost:3000/api/ac-bills/payments/${acClaimId}/reverse`, {
        token: owner.token,
        body: { reason: "Cash not received yet" },
      }),
      { params: Promise.resolve({ paymentId: acClaimId }) }
    );
    expect(revAc.status).toBe(200);
    const unlockedReading = await MeterReading.findById(reading._id).lean();
    expect(unlockedReading.status).toBe("SENT");
    expect(unlockedReading.allocations[0].status).toBe("UNPAID");
    expect(await LedgerEntry.countDocuments({ type: "REVERSAL", amount: 20000 })).toBe(1);
  });

  it("builds valid WhatsApp links and stores/removes Web Push subscriptions", async () => {
    expect(buildRentReminderWhatsappUrl({ phone: "9876543210", tenantName: "A", amountFormatted: "₹5,000", billingMonth: "2027-01" })).toContain("https://wa.me/919876543210");
    expect(buildAcBillWhatsappUrl({ phone: "9876543210", tenantName: "A", roomNumber: "101", periodLabel: "Jan–Feb 2027", amountFormatted: "₹400" })).toContain("AC%20electricity");
    expect(buildReceiptShareWhatsappUrl({ phone: "9876543210", tenantName: "A", amountFormatted: "₹5,000", receiptNumber: "RCP-1" })).toContain("RCP-1");
    expect(buildLeaveAckWhatsappUrl({ phone: "9876543210", tenantName: "A", checkoutDateText: "01 Feb 2027", statusText: "acknowledged" })).toContain("acknowledged");

    const tenant = await createAuthedUser({ role: "TENANT", phone: "9000050001" });
    const endpoint = "https://fcm.googleapis.com/fcm/send/example-endpoint-123";
    const subRes = await pushSubPost(
      reqJson("http://localhost:3000/api/push/subscribe", {
        token: tenant.token,
        body: { endpoint, keys: { p256dh: "BEl62iUYgUivxIkv69yViEuiBIa", auth: "tBHItJI5svbpez7KI4CCXg" } },
      })
    );
    expect(subRes.status).toBe(201);
    expect(await PushSubscription.countDocuments({ userId: tenant.user._id })).toBe(1);

    const delRes = await pushSubDel(
      reqJson("http://localhost:3000/api/push/subscribe", {
        method: "DELETE",
        token: tenant.token,
        body: { endpoint },
      })
    );
    expect(delRes.status).toBe(200);
    expect(await PushSubscription.countDocuments({ userId: tenant.user._id })).toBe(0);
  });
});
