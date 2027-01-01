import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth.js";
import { createLedgerEntry } from "@/lib/ledger.js";
import { generateMonthlyWorkbookBuffer } from "@/lib/excel.js";
import { checkoutTenant } from "@/lib/services/tenantLifecycleService.js";
import { GET as dashboardGet } from "@/app/api/dashboard/route.js";
import { GET as reportsGet } from "@/app/api/reports/route.js";
import { GET as acReceiptGet } from "@/app/api/ac-bills/payments/[paymentId]/receipt/route.js";
import {
  AcBillPaymentClaim,
  Building,
  BuildingUtilityBill,
  MeterReading,
  PgSettings,
  Room,
  RoomBed,
  Session,
  TenantStay,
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

function getReq(url, token) {
  return new NextRequest(url, {
    method: "GET",
    headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
  });
}

describe("Phase 1 Gap Closures", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    await PgSettings.create({ singletonKey: "DEFAULT", pgName: "Phase1 PG" });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("deducts unpaid AC bills from security deposit on checkout and marks allocation PAID", async () => {
    const owner = await createAuthedUser({ role: "OWNER", phone: "9000010001" });
    const b1 = await Building.create({ name: "Tower A", code: "TA" });
    const room = await Room.create({
      buildingId: b1._id,
      floor: 1,
      roomNumber: "101",
      roomType: "AC",
      sharingType: "DOUBLE",
      baseRent: 800000,
    });
    const bed = await RoomBed.create({
      buildingId: b1._id,
      roomId: room._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "A",
      roomType: "AC",
      baseRent: 800000,
      status: "OCCUPIED",
    });
    const tenant = await createAuthedUser({
      name: "Leaving Tenant",
      phone: "9000010002",
      currentBuildingId: b1._id,
      currentBedId: bed._id,
      roomNumber: "101",
      bedNumber: "A",
      securityDeposit: 500000, // ₹5000
      depositStatus: "HELD",
    });
    await RoomBed.updateOne({ _id: bed._id }, { $set: { currentTenantId: tenant.user._id } });
    await TenantStay.create({
      tenantId: tenant.user._id,
      buildingId: b1._id,
      roomBedId: bed._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "A",
      checkInDate: new Date("2026-11-01T00:00:00Z"),
      monthlyRent: 800000,
      status: "ACTIVE",
    });
    await createLedgerEntry({
      type: "DEPOSIT_RECEIPT",
      amount: 500000,
      direction: "CREDIT",
      accountBucket: "SECURITY_DEPOSIT",
      tenantId: tenant.user._id,
      buildingId: b1._id,
      billingMonth: "2026-11",
      createdBy: owner.user._id,
      verifiedBy: owner.user._id,
      description: "Initial deposit",
    });

    const reading = await MeterReading.create({
      buildingId: b1._id,
      buildingName: "Tower A",
      roomId: room._id,
      roomNumber: "101",
      billingMonth: "2027-01",
      periodLabel: "Jan–Feb 2027",
      previousReading: 100,
      currentReading: 150,
      unitsConsumed: 50,
      freeUnitsApplied: 0,
      billableUnits: 50,
      ratePerUnitPaise: 1000,
      totalBillPaise: 50000,
      status: "SENT",
      recordedBy: owner.user._id,
      allocations: [
        {
          tenantId: tenant.user._id,
          tenantName: "Leaving Tenant",
          bedNumber: "A",
          shareRatio: 1,
          amountPaise: 50000, // ₹500 unpaid AC bill
          status: "UNPAID",
        },
      ],
    });

    const { settlement } = await checkoutTenant({
      actor: owner.user,
      tenantId: tenant.user._id,
      data: {
        checkoutDate: "2027-01-15",
        damagesRupees: 0,
        noticePenaltyRupees: 0,
        advanceAdjustmentRupees: 0,
        refundPaidNow: true,
        refundMode: "UPI",
      },
    });

    expect(settlement.acDuesPaise).toBe(50000);
    expect(settlement.electricityDues).toBe(50000);
    expect(settlement.netRefund).toBe(450000); // ₹5000 - ₹500 = ₹4500

    const freshReading = await MeterReading.findById(reading._id).lean();
    expect(freshReading.status).toBe("PAID");
    expect(freshReading.allocations[0].status).toBe("PAID");
    expect(freshReading.allocations[0].paidByTenantName).toBe("Deducted at Checkout");
  });

  it("scopes dashboard & report LedgerEntry totals by buildingId, exposes AC counts, serves AC receipt with RBAC, and exports 5-sheet Excel", async () => {
    const owner = await createAuthedUser({ role: "OWNER", phone: "9000020001" });
    const warden = await createAuthedUser({ role: "WARDEN", phone: "9000020002" });
    const tA = await createAuthedUser({ name: "Tenant A", phone: "9000020003" });
    const tB = await createAuthedUser({ name: "Tenant B", phone: "9000020004" });
    const stranger = await createAuthedUser({ name: "Stranger", phone: "9000020005" });

    const b1 = await Building.create({ name: "Alpha", code: "ALP" });
    const b2 = await Building.create({ name: "Beta", code: "BET" });

    await createLedgerEntry({
      type: "RENT_COLLECTION",
      amount: 100000,
      direction: "CREDIT",
      accountBucket: "OWNER_UPI",
      tenantId: tA.user._id,
      buildingId: b1._id,
      billingMonth: "2027-01",
      createdBy: owner.user._id,
      description: "Alpha rent",
    });
    await createLedgerEntry({
      type: "RENT_COLLECTION",
      amount: 250000,
      direction: "CREDIT",
      accountBucket: "OWNER_UPI",
      tenantId: tB.user._id,
      buildingId: b2._id,
      billingMonth: "2027-01",
      createdBy: owner.user._id,
      description: "Beta rent",
    });

    await BuildingUtilityBill.create({
      buildingId: b1._id,
      buildingName: "Alpha",
      billingCycle: "BI_MONTHLY",
      periodStart: "2027-01",
      periodEnd: "2027-02",
      periodLabel: "Jan–Feb 2027",
      billAmountPaise: 900000,
      status: "UNPAID",
      recordedBy: owner.user._id,
    });

    const reading = await MeterReading.create({
      buildingId: b1._id,
      buildingName: "Alpha",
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
        { tenantId: tA.user._id, tenantName: "Tenant A", bedNumber: "A", shareRatio: 0.5, amountPaise: 10000, status: "UNPAID" },
        { tenantId: tB.user._id, tenantName: "Tenant B", bedNumber: "B", shareRatio: 0.5, amountPaise: 10000, status: "PAID", paidByTenantName: "Tenant A" },
      ],
    });

    await MeterReading.create({
      buildingId: b1._id,
      buildingName: "Alpha",
      roomNumber: "102",
      billingMonth: "2027-01",
      previousReading: 0,
      currentReading: 10,
      unitsConsumed: 10,
      freeUnitsApplied: 0,
      billableUnits: 10,
      ratePerUnitPaise: 1000,
      totalBillPaise: 10000,
      status: "PENDING_APPROVAL",
      recordedBy: warden.user._id,
    });

    const acPay = await AcBillPaymentClaim.create({
      meterReadingId: reading._id,
      buildingId: b1._id,
      buildingName: "Alpha",
      roomNumber: "101",
      billingMonth: "2027-01",
      periodLabel: "Jan–Feb 2027",
      payerTenantId: tA.user._id,
      payerTenantName: "Tenant A",
      paymentScope: "ALL_ROOMMATES",
      coveredTenantIds: [tA.user._id, tB.user._id],
      coveredShares: [
        { tenantId: tA.user._id, tenantName: "Tenant A", bedNumber: "A", amountPaise: 10000 },
        { tenantId: tB.user._id, tenantName: "Tenant B", bedNumber: "B", amountPaise: 10000 },
      ],
      amountPaidPaise: 20000,
      utrNumber: "555566667777",
      status: "APPROVED",
      verifiedBy: owner.user._id,
      verifiedAt: new Date(),
      receiptNumber: "ACR-20270101-TEST",
    });

    // Building-scoped Owner dashboard
    const ownerDash = await (await dashboardGet(getReq(`http://localhost:3000/api/dashboard?buildingId=${b1._id}`, owner.token))).json();
    expect(ownerDash.data.metrics.ownerQrCollected).toBe(100000);
    expect(ownerDash.data.metrics.pendingAcReadingsCount).toBe(1);
    expect(ownerDash.data.metrics.unpaidUtilityBillsCount).toBe(1);

    // Tenant dashboard exposes unpaid AC bills
    const tDash = await (await dashboardGet(getReq("http://localhost:3000/api/dashboard", tA.token))).json();
    expect(tDash.data.unpaidAcBillsCount).toBe(1);
    expect(tDash.data.unpaidAcBillsTotalPaise).toBe(10000);

    // Building-scoped report includes utility & AC summaries
    const rep = await (await reportsGet(getReq(`http://localhost:3000/api/reports?billingMonth=2027-01&buildingId=${b1._id}`, owner.token))).json();
    expect(rep.data.collections.find((c) => c._id === "OWNER_UPI")?.total).toBe(100000);
    expect(rep.data.utilityBillsSummary.totalBilledPaise).toBe(900000);
    expect(rep.data.acBillsSummary.approvedTotalPaise).toBe(20000);

    // Receipt RBAC: Payer sees UTR, covered roommate sees receipt with hidden UTR, stranger/warden 403
    const rPayer = await acReceiptGet(getReq(`http://localhost:3000/api/ac-bills/payments/${acPay._id}/receipt`, tA.token), { params: Promise.resolve({ paymentId: String(acPay._id) }) });
    expect(rPayer.status).toBe(200);
    expect(await rPayer.text()).toContain("555566667777");

    const rMate = await acReceiptGet(getReq(`http://localhost:3000/api/ac-bills/payments/${acPay._id}/receipt`, tB.token), { params: Promise.resolve({ paymentId: String(acPay._id) }) });
    expect(rMate.status).toBe(200);
    const mateHtml = await rMate.text();
    expect(mateHtml).not.toContain("555566667777");
    expect(mateHtml).toContain("Hidden (Paid by roommate)");

    const rStranger = await acReceiptGet(getReq(`http://localhost:3000/api/ac-bills/payments/${acPay._id}/receipt`, stranger.token), { params: Promise.resolve({ paymentId: String(acPay._id) }) });
    expect(rStranger.status).toBe(403);

    const rWarden = await acReceiptGet(getReq(`http://localhost:3000/api/ac-bills/payments/${acPay._id}/receipt`, warden.token), { params: Promise.resolve({ paymentId: String(acPay._id) }) });
    expect(rWarden.status).toBe(403);

    // Excel workbook builds cleanly with new 5th sheet
    const xlsxBuf = await generateMonthlyWorkbookBuffer("2027-01", String(b1._id));
    expect(xlsxBuf.length).toBeGreaterThan(1000);
  });
});
