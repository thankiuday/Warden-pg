import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import crypto from "crypto";
import mongoose from "mongoose";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { encryptSensitive, hashSecret, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth.js";
import { createLedgerEntry } from "@/lib/ledger.js";
import { GET as reportsViewGet } from "@/app/api/reports/view/route.js";
import {
  AcBillPaymentClaim,
  Building,
  BuildingUtilityBill,
  Expense,
  MeterReading,
  PgSettings,
  Room,
  RoomBed,
  Session,
  StaffContact,
  StaffSalaryPayment,
  Subscription,
  Ticket,
  User,
} from "@/models/index.js";

async function createAuthedUser(overrides = {}) {
  const user = await User.create({
    name: "Test User",
    phone: `98765${Math.floor(10000 + Math.random() * 89999)}`,
    email: "tenant@example.com",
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

describe("GET /api/reports/view (In-App Reports Parity)", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    await PgSettings.create({ singletonKey: "DEFAULT", pgName: "View PG" });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("enforces OWNER-only RBAC, returns Ledger-accurate KPIs, WhatsApp links, building/range filtering, and leaks no secrets", async () => {
    const owner = await createAuthedUser({ role: "OWNER", name: "Owner", phone: "9000900001" });
    const warden = await createAuthedUser({ role: "WARDEN", name: "Warden", phone: "9000900002" });
    const b1 = await Building.create({ name: "Alpha Wing", code: "AW", utilityBillingCycle: "BI_MONTHLY" });
    const b2 = await Building.create({ name: "Beta Wing", code: "BW", utilityBillingCycle: "MONTHLY" });

    const r1 = await Room.create({ buildingId: b1._id, floor: 1, roomNumber: "101", roomType: "AC", sharingType: "DOUBLE", baseRent: 800000 });
    const bedA = await RoomBed.create({ buildingId: b1._id, roomId: r1._id, floor: 1, roomNumber: "101", bedNumber: "A", roomType: "AC", sharingType: "DOUBLE", baseRent: 800000, status: "OCCUPIED" });
    await RoomBed.create({ buildingId: b1._id, roomId: r1._id, floor: 1, roomNumber: "101", bedNumber: "B", roomType: "AC", sharingType: "DOUBLE", baseRent: 800000, status: "VACANT" });

    const r2 = await Room.create({ buildingId: b2._id, floor: 1, roomNumber: "201", roomType: "NON_AC", sharingType: "SINGLE", baseRent: 600000 });
    const bedC = await RoomBed.create({ buildingId: b2._id, roomId: r2._id, floor: 1, roomNumber: "201", bedNumber: "A", roomType: "NON_AC", sharingType: "SINGLE", baseRent: 600000, status: "OCCUPIED" });

    const secretPinHash = hashSecret("9988");
    const tA = await createAuthedUser({
      name: "Alice Active",
      phone: "9111111111",
      pinHash: secretPinHash,
      kycIdEncrypted: encryptSensitive("999988887777"),
      kycIdMasked: "XXXXXXXX-7777",
      currentBuildingId: b1._id,
      currentBedId: bedA._id,
      buildingName: "Alpha Wing",
      roomNumber: "101",
      bedNumber: "A",
      monthlyRent: 800000,
      securityDeposit: 1600000,
      depositStatus: "NOT_APPLICABLE",
      joiningDate: new Date("2026-11-01T00:00:00Z"),
    });
    const tB = await createAuthedUser({
      name: "Beta Tenant",
      phone: "9222222222",
      currentBuildingId: b2._id,
      currentBedId: bedC._id,
      buildingName: "Beta Wing",
      roomNumber: "201",
      bedNumber: "A",
      monthlyRent: 600000,
      securityDeposit: 0,
      depositStatus: "NOT_APPLICABLE",
    });

    // Onboarding deposit & rent (no PaymentClaim)
    await createLedgerEntry({
      type: "DEPOSIT_RECEIPT", amount: 1600000, direction: "CREDIT", accountBucket: "SECURITY_DEPOSIT",
      tenantId: tA.user._id, buildingId: b1._id, billingMonth: "2026-11", createdBy: owner.user._id, description: "Onboarding deposit",
    });
    await createLedgerEntry({
      type: "RENT_COLLECTION", amount: 800000, direction: "CREDIT", accountBucket: "OWNER_UPI",
      tenantId: tA.user._id, buildingId: b1._id, billingMonth: "2026-11", createdBy: owner.user._id, description: "Initial onboarding rent",
    });

    await Subscription.create({
      tenantId: tA.user._id, buildingId: b1._id, buildingName: "Alpha Wing", roomNumber: "101", bedNumber: "A",
      billingMonth: "2026-11", cycleStart: new Date("2026-11-01T00:00:00Z"), cycleEnd: new Date("2026-11-30T23:59:59Z"), dueDate: new Date("2026-11-05T00:00:00Z"),
      baseRent: 800000, totalAmount: 800000, paidAmount: 800000, status: "CLOSED",
    });
    await Subscription.create({
      tenantId: tA.user._id, buildingId: b1._id, buildingName: "Alpha Wing", roomNumber: "101", bedNumber: "A",
      billingMonth: "2027-01", cycleStart: new Date("2027-01-01T00:00:00Z"), cycleEnd: new Date("2027-01-31T23:59:59Z"), dueDate: new Date("2027-01-05T00:00:00Z"),
      baseRent: 800000, totalAmount: 800000, paidAmount: 0, status: "ACTIVE",
    });
    // Orphan subscription from deleted tenant should be excluded
    await Subscription.create({
      tenantId: new mongoose.Types.ObjectId(), buildingId: b1._id, buildingName: "Alpha Wing", roomNumber: "101", bedNumber: "B",
      billingMonth: "2027-01", cycleStart: new Date("2027-01-01T00:00:00Z"), cycleEnd: new Date("2027-01-31T23:59:59Z"), dueDate: new Date("2027-01-05T00:00:00Z"),
      baseRent: 950000, totalAmount: 950000, paidAmount: 0, status: "ACTIVE",
    });
    // Beta Wing subscription (for building filter check)
    await Subscription.create({
      tenantId: tB.user._id, buildingId: b2._id, buildingName: "Beta Wing", roomNumber: "201", bedNumber: "A",
      billingMonth: "2027-01", cycleStart: new Date("2027-01-01T00:00:00Z"), cycleEnd: new Date("2027-01-31T23:59:59Z"), dueDate: new Date("2027-01-05T00:00:00Z"),
      baseRent: 600000, totalAmount: 600000, paidAmount: 0, status: "ACTIVE",
    });

    await BuildingUtilityBill.create({
      buildingId: b1._id, buildingName: "Alpha Wing", billingCycle: "BI_MONTHLY", periodStart: "2026-11", periodEnd: "2027-01", periodLabel: "Nov 2026–Jan 2027",
      totalUnits: 900, billAmountPaise: 900000, status: "PAID", recordedBy: owner.user._id,
    });
    const mr = await MeterReading.create({
      buildingId: b1._id, buildingName: "Alpha Wing", roomNumber: "101", billingMonth: "2027-01", periodLabel: "Nov 2026–Jan 2027",
      previousReading: 100, currentReading: 150, unitsConsumed: 50, freeUnitsApplied: 0, billableUnits: 50, ratePerUnitPaise: 1000, totalBillPaise: 50000,
      status: "SENT", recordedBy: owner.user._id,
      allocations: [
        { tenantId: tA.user._id, tenantName: "Alice Active", bedNumber: "A", shareRatio: 1, amountPaise: 50000, status: "UNPAID" },
      ],
    });
    await AcBillPaymentClaim.create({
      meterReadingId: mr._id, buildingId: b1._id, buildingName: "Alpha Wing", roomNumber: "101", billingMonth: "2027-01", periodLabel: "Nov 2026–Jan 2027",
      payerTenantId: tA.user._id, payerTenantName: "Alice Active", paymentScope: "SELF", coveredTenantIds: [tA.user._id],
      coveredShares: [{ tenantId: tA.user._id, tenantName: "Alice Active", bedNumber: "A", amountPaise: 50000 }],
      amountPaidPaise: 50000, status: "PENDING",
    });

    await Expense.create({ buildingId: b1._id, buildingName: "Alpha Wing", billingMonth: "2027-01", amount: 150000, category: "MAINTENANCE", note: "Fan repair", loggedBy: owner.user._id, approvalStatus: "APPROVED" });
    const staff = await StaffContact.create({ name: "Ramesh", role: "COOK", callNumber: "9999911111", buildingId: b1._id });
    await StaffSalaryPayment.create({ staffId: staff._id, staffName: "Ramesh", staffRole: "COOK", buildingId: b1._id, billingMonth: "2027-01", amountPaise: 100000, recordedBy: owner.user._id });
    await Ticket.create({ ticketCode: "TKT-1", tenantId: tA.user._id, tenantName: "Alice Active", buildingId: b1._id, roomNumber: "101", bedNumber: "A", monthKey: "2027-01", category: "MAINTENANCE", subject: "Tap leak", description: "Fix tap", status: "OPEN" });

    // RBAC: WARDEN & TENANT denied
    for (const token of [warden.token, tA.token]) {
      const req = new NextRequest("http://localhost:3000/api/reports/view?range=all", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      });
      expect((await reportsViewGet(req)).status).toBe(403);
    }

    // OWNER: all buildings, all time
    const allReq = new NextRequest("http://localhost:3000/api/reports/view?range=all", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${owner.token}` },
    });
    const allRes = await reportsViewGet(allReq);
    expect(allRes.status).toBe(200);
    const bodyText = await allRes.text();
    const json = JSON.parse(bodyText);
    expect(json.success).toBe(true);
    const d = json.data;

    // Never leaks sensitive fields
    expect(bodyText).not.toContain(secretPinHash);
    expect(bodyText).not.toContain("999988887777");
    expect(bodyText).not.toContain("kycIdEncrypted");
    expect(bodyText).not.toContain("pinHash");

    // Accurate summary KPIs
    expect(d.summary.totalBeds).toBe(3);
    expect(d.summary.occupiedBeds).toBe(2);
    expect(d.summary.occupancyPct).toBe(67);
    expect(d.summary.vacancyLossMonthlyPaise).toBe(800000);
    expect(d.summary.rentBilledPaise).toBe(2200000); // 8k + 8k + 6k (orphan 9.5k excluded)
    expect(d.summary.rentCollectedPaise).toBe(800000); // onboarding ledger entry included
    expect(d.summary.depositsHeldPaise).toBe(1600000); // reconciled from ledger
    expect(d.summary.cashProfitPaise).toBe(800000 - (900000 + 150000 + 100000)); // -350000
    expect(d.summary.pendingAcPayments).toBe(1);
    expect(d.summary.openTickets).toBe(1);

    // Who Owes includes Alice with WhatsApp URL
    const aliceOwe = d.whoOwes.find((x) => x.name === "Alice Active");
    expect(aliceOwe).toBeTruthy();
    expect(aliceOwe.rentDuePaise).toBe(800000);
    expect(aliceOwe.acDuePaise).toBe(50000);
    expect(aliceOwe.whatsappUrl).toContain("https://wa.me/919111111111");

    // Reconciled tenant deposit status
    const aliceTenant = d.tenants.find((t) => t.name === "Alice Active");
    expect(aliceTenant.depositStatus).toBe("HELD");
    expect(aliceTenant.depositHeldPaise).toBe(1600000);
    expect(aliceTenant.missingKyc).toBe(false);
    expect(d.tenants.find((t) => t.name === "Beta Tenant").missingKyc).toBe(true);

    // Rent payments merges onboarding entry
    expect(d.rentPayments.some((p) => p.source === "ONBOARDING / DIRECT" && p.amountPaise === 800000)).toBe(true);
    expect(d.acShares).toHaveLength(1);
    expect(d.utilityBills).toHaveLength(1);
    expect(d.utilityBills[0].coveredMonths).toBe(3);
    expect(d.combinedRows.length).toBeGreaterThanOrEqual(5);

    // Building filter scopes to Alpha Wing only
    const b1Req = new NextRequest(`http://localhost:3000/api/reports/view?range=all&buildingId=${b1._id}`, {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${owner.token}` },
    });
    const b1Data = (await (await reportsViewGet(b1Req)).json()).data;
    expect(b1Data.summary.rentBilledPaise).toBe(1600000);
    expect(b1Data.tenants.every((t) => t.buildingName === "Alpha Wing")).toBe(true);

    // Month filter scopes to 2027-01
    const mReq = new NextRequest(`http://localhost:3000/api/reports/view?range=month&billingMonth=2027-01&buildingId=${b1._id}`, {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${owner.token}` },
    });
    const mData = (await (await reportsViewGet(mReq)).json()).data;
    expect(mData.summary.rentBilledPaise).toBe(800000);
    expect(mData.summary.rentCollectedPaise).toBe(0);
    expect(mData.utilityBills).toHaveLength(1); // Nov-Jan overlaps Jan

    // Custom range filter scopes to 2026-11..2026-11
    const cReq = new NextRequest(`http://localhost:3000/api/reports/view?range=custom&startMonth=2026-11&endMonth=2026-11&buildingId=${b1._id}`, {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${owner.token}` },
    });
    const cData = (await (await reportsViewGet(cReq)).json()).data;
    expect(cData.summary.rentBilledPaise).toBe(800000);
    expect(cData.summary.rentCollectedPaise).toBe(800000);
    expect(cData.rentPayments).toHaveLength(1);
  });
});
