import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth.js";
import { GET as utilityGet, POST as utilityPost } from "@/app/api/utility-bills/route.js";
import { PATCH as utilityPatch } from "@/app/api/utility-bills/[id]/route.js";
import { GET as electricityGet, POST as electricityPost } from "@/app/api/electricity/route.js";
import { POST as electricityApprovePost } from "@/app/api/electricity/[id]/approve/route.js";
import { GET as acBillsGet } from "@/app/api/ac-bills/route.js";
import { POST as acPayPost } from "@/app/api/ac-bills/[id]/payments/route.js";
import { POST as acVerifyPost } from "@/app/api/ac-bills/payments/[paymentId]/verify/route.js";
import {
  AcBillPaymentClaim,
  Building,
  BuildingUtilityBill,
  LedgerEntry,
  MeterReading,
  Notification,
  PaymentClaim,
  PaymentReceiver,
  PgSettings,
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

describe("Building utility tracking & AC room electricity billing", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    await PgSettings.create({
      singletonKey: "DEFAULT",
      pgName: "Test PG",
      electricityRatePerUnitPaise: 900,
      electricityFreeUnitsPerRoom: 0,
      requirePaymentScreenshot: false,
    });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("tracks building bi-monthly utility bills internally and blocks tenants", async () => {
    const owner = await createAuthedUser({ role: "OWNER", phone: "9000000001" });
    const warden = await createAuthedUser({ role: "WARDEN", phone: "9000000002" });
    const tenant = await createAuthedUser({ role: "TENANT", phone: "9000000003" });
    const building = await Building.create({
      name: "Sunrise PG",
      code: "SUN",
      utilityBillingCycle: "BI_MONTHLY",
    });

    // Tenant blocked
    const tGet = await utilityGet(reqJson("http://localhost:3000/api/utility-bills", { method: "GET", token: tenant.token }));
    expect(tGet.status).toBe(403);

    // Warden logs 2-month DISCOM bill
    const createRes = await utilityPost(
      reqJson("http://localhost:3000/api/utility-bills", {
        token: warden.token,
        body: {
          buildingId: String(building._id),
          billingCycle: "BI_MONTHLY",
          periodStart: "2027-01",
          periodEnd: "2027-02",
          totalUnits: 1200,
          billAmountRupees: 10800,
          notes: "Jan-Feb DISCOM main meter",
        },
      })
    );
    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    expect(createdJson.data.bill.periodLabel).toBe("Jan–Feb 2027");
    expect(createdJson.data.bill.billAmountPaise).toBe(1080000);

    // Duplicate same cycle blocked (409)
    const dupRes = await utilityPost(
      reqJson("http://localhost:3000/api/utility-bills", {
        token: owner.token,
        body: {
          buildingId: String(building._id),
          billingCycle: "BI_MONTHLY",
          periodStart: "2027-01",
          periodEnd: "2027-02",
          billAmountRupees: 10000,
        },
      })
    );
    expect(dupRes.status).toBe(409);

    // Mark PAID
    const patchRes = await utilityPatch(
      reqJson(`http://localhost:3000/api/utility-bills/${createdJson.data.bill._id}`, {
        method: "PATCH",
        token: owner.token,
        body: { status: "PAID", paymentRef: "EB-2027-01" },
      }),
      { params: Promise.resolve({ id: createdJson.data.bill._id }) }
    );
    expect(patchRes.status).toBe(200);
    const saved = await BuildingUtilityBill.findById(createdJson.data.bill._id).lean();
    expect(saved.status).toBe("PAID");
    expect(saved.paidAt).toBeTruthy();
  });

  it("enforces AC-only billing, Owner approval before notifying tenants, equal split, SELF vs ALL_ROOMMATES payment, Owner-only verification, and never touches rent Subscription", async () => {
    const owner = await createAuthedUser({ role: "OWNER", name: "Owner Ji", phone: "9100000001" });
    const warden = await createAuthedUser({ role: "WARDEN", name: "Warden Ji", phone: "9100000002" });
    const building = await Building.create({ name: "Alpha PG", code: "ALP", utilityBillingCycle: "BI_MONTHLY" });

    await PaymentReceiver.create({
      role: "OWNER",
      receiverName: "Owner UPI",
      upiId: "owner@okaxis",
      isActive: true,
      isDefault: true,
    });

    const acRoom = await Room.create({
      buildingId: building._id,
      floor: 1,
      roomNumber: "101",
      sharingType: "TRIPLE",
      roomType: "AC",
      baseRent: 800000,
      lastMeterReading: 100,
    });
    const nonAcRoom = await Room.create({
      buildingId: building._id,
      floor: 1,
      roomNumber: "102",
      sharingType: "DOUBLE",
      roomType: "NON_AC",
      baseRent: 600000,
    });

    const tA = await createAuthedUser({ name: "Aarav", phone: "9200000001", currentBuildingId: building._id, roomNumber: "101", bedNumber: "A" });
    const tB = await createAuthedUser({ name: "Bhavesh", phone: "9200000002", currentBuildingId: building._id, roomNumber: "101", bedNumber: "B" });
    const tC = await createAuthedUser({ name: "Chirag", phone: "9200000003", currentBuildingId: building._id, roomNumber: "101", bedNumber: "C" });

    await RoomBed.insertMany([
      { buildingId: building._id, roomId: acRoom._id, floor: 1, roomNumber: "101", bedNumber: "A", roomType: "AC", baseRent: 800000, status: "OCCUPIED", currentTenantId: tA.user._id, lastMeterReading: 100 },
      { buildingId: building._id, roomId: acRoom._id, floor: 1, roomNumber: "101", bedNumber: "B", roomType: "AC", baseRent: 800000, status: "OCCUPIED", currentTenantId: tB.user._id, lastMeterReading: 100 },
      { buildingId: building._id, roomId: acRoom._id, floor: 1, roomNumber: "101", bedNumber: "C", roomType: "AC", baseRent: 800000, status: "OCCUPIED", currentTenantId: tC.user._id, lastMeterReading: 100 },
      { buildingId: building._id, roomId: nonAcRoom._id, floor: 1, roomNumber: "102", bedNumber: "A", roomType: "NON_AC", baseRent: 600000, status: "VACANT" },
    ]);

    const subA = await Subscription.create({
      tenantId: tA.user._id,
      buildingId: building._id,
      roomNumber: "101",
      bedNumber: "A",
      billingMonth: "2027-01",
      cycleStart: new Date("2027-01-01T00:00:00Z"),
      cycleEnd: new Date("2027-01-31T23:59:59Z"),
      dueDate: new Date("2027-01-05T23:59:59Z"),
      baseRent: 800000,
      electricityShare: 0,
      totalAmount: 800000,
      paidAmount: 0,
      status: "ACTIVE",
    });

    // GET /api/electricity returns ONLY AC rooms
    const listRes = await electricityGet(reqJson("http://localhost:3000/api/electricity?billingMonth=2027-01", { method: "GET", token: warden.token }));
    const listJson = await listRes.json();
    expect(listJson.data.rooms.map((r) => r.roomNumber)).toEqual(["101"]);

    // Non-AC room rejected
    const nonAcRes = await electricityPost(
      reqJson("http://localhost:3000/api/electricity", {
        token: warden.token,
        body: {
          roomId: String(nonAcRoom._id),
          roomNumber: "102",
          billingMonth: "2027-01",
          currentReading: 50,
          ratePerUnitRupees: 10,
        },
      })
    );
    expect(nonAcRes.status).toBe(400);
    expect((await nonAcRes.json()).errorCode).toBe("NON_AC_ROOM");

    // Warden logs AC room reading: 100 -> 130 = 30 units * ₹10/unit = ₹300 (30000 paise -> ₹100 each)
    const recRes = await electricityPost(
      reqJson("http://localhost:3000/api/electricity", {
        token: warden.token,
        body: {
          roomId: String(acRoom._id),
          roomNumber: "101",
          billingMonth: "2027-01",
          periodStart: "2027-01",
          periodEnd: "2027-02",
          currentReading: 130,
          ratePerUnitRupees: 10,
          approveImmediately: true, // Warden MUST NOT be allowed to bypass Owner approval
        },
      })
    );
    expect(recRes.status).toBe(201);
    const recJson = await recRes.json();
    const readingId = recJson.data.reading._id;
    expect(recJson.data.reading.status).toBe("PENDING_APPROVAL");
    expect(recJson.data.reading.totalBillPaise).toBe(30000);
    expect(recJson.data.reading.allocations.map((a) => a.amountPaise)).toEqual([10000, 10000, 10000]);

    // Tenants NOT notified before Owner approves!
    expect(await Notification.countDocuments({ userId: { $in: [tA.user._id, tB.user._id, tC.user._id] } })).toBe(0);

    // Owner approves -> status SENT, tenants notified, Subscription.electricityShare STILL 0
    const appRes = await electricityApprovePost(
      reqJson(`http://localhost:3000/api/electricity/${readingId}/approve`, { token: owner.token }),
      { params: Promise.resolve({ id: readingId }) }
    );
    expect(appRes.status).toBe(200);
    expect((await appRes.json()).data.reading.status).toBe("SENT");
    expect(await Notification.countDocuments({ userId: { $in: [tA.user._id, tB.user._id, tC.user._id] } })).toBe(3);

    const freshSubA = await Subscription.findById(subA._id).lean();
    expect(freshSubA.electricityShare).toBe(0);
    expect(freshSubA.totalAmount).toBe(800000);

    // Duplicate UTR guard across rent PaymentClaim and AcBillPaymentClaim
    await PaymentClaim.create({
      subscriptionId: subA._id,
      tenantId: tA.user._id,
      tenantName: "Aarav",
      roomNumber: "101",
      bedNumber: "A",
      billingMonth: "2027-01",
      amountPaid: 100000,
      paidTo: "OWNER",
      utrNumber: "111122223333",
      status: "APPROVED",
    });

    const dupUtrRes = await acPayPost(
      reqJson(`http://localhost:3000/api/ac-bills/${readingId}/payments`, {
        token: tA.token,
        body: { paymentScope: "SELF", utrNumber: "111122223333" },
      }),
      { params: Promise.resolve({ id: readingId }) }
    );
    expect(dupUtrRes.status).toBe(409);

    // Tenant A pays SELF share
    const payARes = await acPayPost(
      reqJson(`http://localhost:3000/api/ac-bills/${readingId}/payments`, {
        token: tA.token,
        body: { paymentScope: "SELF", utrNumber: "444455556666" },
      }),
      { params: Promise.resolve({ id: readingId }) }
    );
    expect(payARes.status).toBe(201);
    const payAId = (await payARes.json()).data.claim._id;

    // Double payment on A's pending share blocked
    const payADup = await acPayPost(
      reqJson(`http://localhost:3000/api/ac-bills/${readingId}/payments`, {
        token: tA.token,
        body: { paymentScope: "SELF", utrNumber: "444455556667" },
      }),
      { params: Promise.resolve({ id: readingId }) }
    );
    expect(payADup.status).toBe(409);

    // Warden CANNOT verify AC payment (403)
    const wardenVerify = await acVerifyPost(
      reqJson(`http://localhost:3000/api/ac-bills/payments/${payAId}/verify`, {
        token: warden.token,
        body: { decision: "APPROVE" },
      }),
      { params: Promise.resolve({ paymentId: payAId }) }
    );
    expect(wardenVerify.status).toBe(403);

    // Owner approves A -> PARTIALLY_PAID & ledger entry recorded
    const appPayA = await acVerifyPost(
      reqJson(`http://localhost:3000/api/ac-bills/payments/${payAId}/verify`, {
        token: owner.token,
        body: { decision: "APPROVE" },
      }),
      { params: Promise.resolve({ paymentId: payAId }) }
    );
    expect(appPayA.status).toBe(200);
    expect((await MeterReading.findById(readingId).lean()).status).toBe("PARTIALLY_PAID");
    expect(await LedgerEntry.countDocuments({ type: "ELECTRICITY_COLLECTION", amount: 10000 })).toBe(1);

    // Tenant B pays ALL_ROOMMATES -> should cover only unpaid B + C (20000 paise, skipping A!)
    const payBCRes = await acPayPost(
      reqJson(`http://localhost:3000/api/ac-bills/${readingId}/payments`, {
        token: tB.token,
        body: { paymentScope: "ALL_ROOMMATES", utrNumber: "777788889999" },
      }),
      { params: Promise.resolve({ id: readingId }) }
    );
    expect(payBCRes.status).toBe(201);
    const payBC = (await payBCRes.json()).data.claim;
    expect(payBC.amountPaidPaise).toBe(20000);
    expect(payBC.coveredShares.map((s) => s.tenantName).sort()).toEqual(["Bhavesh", "Chirag"]);

    // Reject unlocks B & C back to UNPAID
    const rejBC = await acVerifyPost(
      reqJson(`http://localhost:3000/api/ac-bills/payments/${payBC._id}/verify`, {
        token: owner.token,
        body: { decision: "REJECT", rejectionReason: "Screenshot blurry" },
      }),
      { params: Promise.resolve({ paymentId: payBC._id }) }
    );
    expect(rejBC.status).toBe(200);
    const afterRej = await MeterReading.findById(readingId).lean();
    expect(afterRej.allocations.find((a) => a.tenantName === "Bhavesh").status).toBe("UNPAID");
    expect(afterRej.allocations.find((a) => a.tenantName === "Chirag").status).toBe("UNPAID");

    // B pays again -> Owner approves -> reading PAID & C sees "Bhavesh" paid without seeing B's UTR
    const payBC2 = await acPayPost(
      reqJson(`http://localhost:3000/api/ac-bills/${readingId}/payments`, {
        token: tB.token,
        body: { paymentScope: "ALL_ROOMMATES", utrNumber: "999900001111" },
      }),
      { params: Promise.resolve({ id: readingId }) }
    );
    expect(payBC2.status).toBe(201);
    const payBC2Id = (await payBC2.json()).data.claim._id;

    const appPayBC2 = await acVerifyPost(
      reqJson(`http://localhost:3000/api/ac-bills/payments/${payBC2Id}/verify`, {
        token: owner.token,
        body: { decision: "APPROVE" },
      }),
      { params: Promise.resolve({ paymentId: payBC2Id }) }
    );
    expect(appPayBC2.status).toBe(200);
    expect((await MeterReading.findById(readingId).lean()).status).toBe("PAID");

    const cBillsRes = await acBillsGet(reqJson("http://localhost:3000/api/ac-bills", { method: "GET", token: tC.token }));
    const cBillsJson = await cBillsRes.json();
    expect(cBillsJson.data.bills[0].myShare.status).toBe("PAID");
    expect(cBillsJson.data.bills[0].myShare.paidByTenantName).toBe("Bhavesh");
    const cPayRecord = cBillsJson.data.payments.find((p) => p._id === payBC2Id);
    expect(cPayRecord.isPayer).toBe(false);
    expect(cPayRecord.utrNumber).toBe("");
    expect(await AcBillPaymentClaim.countDocuments({ status: "APPROVED" })).toBe(2);
  });
});
