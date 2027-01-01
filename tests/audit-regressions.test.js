import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth.js";
import { buildTenantStatement } from "@/lib/ledger.js";
import { bulkCreateRooms } from "@/lib/services/buildingService.js";
import { onboardTenant, checkoutTenant } from "@/lib/services/tenantLifecycleService.js";
import { submitPaymentClaim, verifyPaymentClaim } from "@/lib/services/billingService.js";
import { calculateWardenCashPosition } from "@/lib/services/wardenCashService.js";
import { generateDueRenewalCycles } from "@/lib/services/renewalService.js";
import { getDepositsOverview } from "@/lib/services/depositService.js";
import { GET as reportsViewGet } from "@/app/api/reports/view/route.js";
import { GET as dashboardGet } from "@/app/api/dashboard/route.js";
import { GET as pnlGet } from "@/app/api/analytics/pnl/route.js";
import { GET as paymentSummaryGet } from "@/app/api/tenants/payment-summary/route.js";
import { GET as reportsJsonGet } from "@/app/api/reports/route.js";
import { POST as reverseClaimPost } from "@/app/api/claims/[id]/reverse/route.js";
import {
  Building,
  BuildingUtilityBill,
  Expense,
  LedgerEntry,
  MeterReading,
  PaymentReceiver,
  PgSettings,
  RoomBed,
  Session,
  StaffContact,
  StaffSalaryPayment,
  Subscription,
  TenantStay,
  User,
} from "@/models/index.js";

async function tokenFor(user) {
  const jti = crypto.randomUUID();
  await Session.create({
    jti,
    userId: user._id,
    role: user.role,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
  return signSessionToken({
    userId: user._id,
    role: user.role,
    jti,
    tokenVersion: user.tokenVersion || 1,
  });
}

function reqFor(url, token, { method = "GET", body = null } = {}) {
  const headers = {
    cookie: `${SESSION_COOKIE_NAME}=${token}`,
    origin: "http://localhost:3000",
    host: "localhost:3000",
  };
  if (body) headers["content-type"] = "application/json";
  return new NextRequest(url, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Audit Regression Suite (P0/P1 Financial & Report Integrity)", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    await PgSettings.create({
      singletonKey: "DEFAULT",
      pgName: "Regression PG",
      fixedBillingDay: 1,
      paymentGraceDays: 5,
      defaultBillingCycleType: "FIXED_FIRST",
      requirePaymentScreenshot: false,
      allowPartialPayments: true,
      emailNotificationsEnabled: false,
    });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("nets reversals across OWNER_UPI & WARDEN_CASH, populates buildingId, attributes Warden staffId, and reconciles checkout deductions", async () => {
    const owner = await User.create({ name: "Owner", phone: "9000001001", pinHash: hashSecret("1234"), role: "OWNER", status: "ACTIVE" });
    const ownerToken = await tokenFor(owner);

    const b1 = await Building.create({ name: "Alpha", code: "AL", totalFloors: 1, isDefault: true });
    const b2 = await Building.create({ name: "Beta", code: "BE", totalFloors: 1 });
    const warden = await User.create({
      name: "Warden",
      phone: "9000001002",
      pinHash: hashSecret("4321"),
      role: "WARDEN",
      status: "ACTIVE",
      assignedBuildingIds: [b1._id, b2._id],
    });

    const ownerQr = await PaymentReceiver.create({ role: "OWNER", receiverName: "Owner QR", upiId: "o@upi", isActive: true, createdBy: owner._id });
    const wardenQr = await PaymentReceiver.create({ role: "WARDEN", receiverName: "Warden QR", upiId: "w@upi", isActive: true, createdBy: owner._id });

    await bulkCreateRooms({
      actor: owner,
      buildingId: b1._id,
      data: { floor: 0, prefix: "10", startNumber: 1, count: 2, padLength: 0, sharingType: "DOUBLE", roomType: "AC", baseRentRupees: 8000 },
    });
    const beds = await RoomBed.find({ buildingId: b1._id }).sort({ roomNumber: 1, bedNumber: 1 }).lean();

    // T1: Onboard PAID (no PaymentClaim) -> ledger must have buildingId
    const t1 = await onboardTenant({
      actor: owner,
      data: {
        bedId: String(beds[0]._id), name: "Onboard Paid", phone: "9111100001", pin: "1111",
        guardianName: "G1", guardianPhone: "9222200001", permanentAddress: "Addr",
        joiningDate: "2026-11-01", monthlyRentRupees: 8000, collectDeposit: true,
        securityDepositRupees: 10000, depositCollectedNow: true,
        initialPaymentStatus: "PAID", initialPaymentMode: "UPI", initialPaymentReceivedBy: "OWNER",
      },
    });
    // T2: Onboard UNPAID with deposit -> pay Nov via Warden QR approved by OWNER, then reverse Dec!
    const t2 = await onboardTenant({
      actor: owner,
      data: {
        bedId: String(beds[1]._id), name: "Warden QR Tenant", phone: "9111100002", pin: "1111",
        guardianName: "G2", guardianPhone: "9222200002", permanentAddress: "Addr",
        joiningDate: "2026-11-01", monthlyRentRupees: 8000, collectDeposit: true,
        securityDepositRupees: 12000, depositCollectedNow: true,
        initialPaymentStatus: "UNPAID",
      },
    });

    await generateDueRenewalCycles({ now: new Date("2026-12-05T10:00:00+05:30") });

    // Check buildingId is set on ALL onboarding ledger entries
    const noBld = await LedgerEntry.countDocuments({ buildingId: null });
    expect(noBld).toBe(0);

    // T2 pays Nov via Warden QR, verified by OWNER -> staffId MUST be warden._id!
    const t2Nov = await Subscription.findOne({ tenantId: t2.tenant._id, billingMonth: "2026-11" });
    const cNov = await submitPaymentClaim({
      actor: t2.tenant,
      data: { subscriptionId: String(t2Nov._id), amountRupees: 8000, paidTo: "WARDEN", receiverId: String(wardenQr._id), utrNumber: "111122223333" },
    });
    await verifyPaymentClaim({ actor: owner, claimId: cNov._id, decision: "APPROVE" });

    const wPos = await calculateWardenCashPosition({ wardenId: warden._id });
    expect(wPos.cashPosition).toBe(800000);

    // T2 pays Dec via Warden QR, verified by Warden, then REVERSED by Owner!
    const t2Dec = await Subscription.findOne({ tenantId: t2.tenant._id, billingMonth: "2026-12" });
    const cDec = await submitPaymentClaim({
      actor: t2.tenant,
      data: { subscriptionId: String(t2Dec._id), amountRupees: 8000, paidTo: "WARDEN", receiverId: String(wardenQr._id), utrNumber: "444455556666" },
    });
    await verifyPaymentClaim({ actor: warden, claimId: cDec._id, decision: "APPROVE" });
    const revRes = await reverseClaimPost(
      reqFor(`http://localhost:3000/api/claims/${cDec._id}/reverse`, ownerToken, { method: "POST", body: { reason: "Bounced cheque" } }),
      { params: Promise.resolve({ id: String(cDec._id) }) }
    );
    expect(revRes.status).toBe(200);

    // Statement for T2 must show net ₹8,000 paid (NOT ₹16,000!)
    const st2 = await buildTenantStatement(t2.tenant._id, owner);
    expect(st2.summary.rentCollectedFromLedger).toBe(800000);
    expect(st2.summary.totalPaidOnSubscriptions).toBe(800000);

    // Payment summary for 2026-12 must NOT leak pending claims from 2026-11
    await submitPaymentClaim({
      actor: t1.tenant,
      data: { subscriptionId: String((await Subscription.findOne({ tenantId: t1.tenant._id, billingMonth: "2026-12" }))._id), amountRupees: 8000, paidTo: "OWNER", receiverId: String(ownerQr._id), utrNumber: "777788889999" },
    });
    const psJan = (await (await paymentSummaryGet(reqFor("http://localhost:3000/api/tenants/payment-summary?range=month&billingMonth=2027-01", ownerToken))).json()).data;
    expect(psJan.summary.pendingProofCount).toBe(0);

    // T2 gets an AC bill of ₹1,000, then checks out with ₹8,000 Dec rent + ₹1,000 AC deducted from ₹12,000 deposit (netRefund = ₹3,000)
    await MeterReading.create({
      buildingId: b1._id, buildingName: b1.name, roomNumber: "101", billingMonth: "2026-12", periodLabel: "2026-12",
      previousReading: 100, currentReading: 200, unitsConsumed: 100, freeUnitsApplied: 0, billableUnits: 100,
      ratePerUnitPaise: 1000, totalBillPaise: 100000, status: "SENT", recordedBy: owner._id, approvedBy: owner._id, approvedAt: new Date(),
      allocations: [{ tenantId: t2.tenant._id, tenantName: t2.tenant.name, bedNumber: "B", shareRatio: 1, amountPaise: 100000, status: "UNPAID" }],
    });
    await checkoutTenant({
      actor: owner,
      tenantId: t2.tenant._id,
      data: { checkoutDate: "2026-12-30", damagesRupees: 0, noticePenaltyRupees: 0, refundPaidNow: true, refundMode: "UPI" },
    });

    // T2 statement depositsHeld MUST be 0 (not gross ₹12,000!)
    const st2After = await buildTenantStatement(t2.tenant._id, owner);
    expect(st2After.summary.netDepositBalance).toBe(0);
    expect(st2After.summary.depositsHeld).toBe(0);

    // Verify Reports View (All vs Building Filter) & exact Billed - Collected === Outstanding!
    await BuildingUtilityBill.create({
      buildingId: b1._id, buildingName: b1.name, billingCycle: "BI_MONTHLY",
      periodStart: "2026-10", periodEnd: "2026-12", periodLabel: "Oct-Dec",
      totalUnits: 300, billAmountPaise: 300000, status: "PAID", recordedBy: owner._id,
    });
    await Expense.create({
      buildingId: null, billingMonth: "2026-12", amount: 250000, category: "OTHER",
      paidFrom: "OWNER_DIRECT", note: "Shared expense", loggedBy: owner._id, approvalStatus: "APPROVED",
    });
    const cook = await StaffContact.create({ name: "Cook", role: "COOK", callNumber: "9888811111", buildingId: b1._id });
    await StaffSalaryPayment.create({ staffId: cook._id, staffName: "Cook", staffRole: "COOK", buildingId: b1._id, billingMonth: "2026-12", amountPaise: 400000, recordedBy: owner._id });

    const repAll = (await (await reportsViewGet(reqFor("http://localhost:3000/api/reports/view?range=all", ownerToken))).json()).data;
    const repB1 = (await (await reportsViewGet(reqFor(`http://localhost:3000/api/reports/view?range=all&buildingId=${b1._id}`, ownerToken))).json()).data;

    // Rent collected: T1 Nov (8000) + T2 Nov (8000) + T2 Dec checkout deduction (8000) = 24000
    expect(repAll.summary.rentCollectedPaise).toBe(2400000);
    expect(repB1.summary.rentCollectedPaise).toBe(2400000);
    expect(repAll.summary.rentBilledPaise - repAll.summary.rentCollectedPaise).toBe(repAll.summary.rentOutstandingPaise);

    // AC collected via checkout deduction = 1000 -> acPending MUST be 0!
    expect(repAll.summary.acCollectedPaise).toBe(100000);
    expect(repAll.summary.acPendingPaise).toBe(0);

    // Monthly rollup sums match summary rent collected!
    expect(repAll.monthlyRollup.reduce((a, m) => a + m.rentCollectedPaise, 0)).toBe(repAll.summary.rentCollectedPaise);

    // Break-even beds normalized by 3 months (Oct, Nov, Dec)
    const expectedAvgOut = Math.round(repAll.summary.totalOutflowPaise / repAll.monthlyRollup.length);
    expect(repAll.summary.breakEvenBeds).toBe(Math.ceil(expectedAvgOut / repAll.summary.avgRentPerBedPaise));

    // P&L Dec 2026 includes Shared/Unassigned expense ₹2,500 AND prorates 3-month ₹3,000 utility by / 3 = ₹1,000!
    const pnlDec = (await (await pnlGet(reqFor("http://localhost:3000/api/analytics/pnl?billingMonth=2026-12", ownerToken))).json()).data;
    expect(pnlDec.totals.expensesPaise).toBe(250000);
    expect(pnlDec.totals.utilityPaise).toBe(100000);
    expect(pnlDec.rows.some((r) => r.code === "SHARED")).toBe(true);

    // Reports JSON mode matches P&L & Dashboard for Dec 2026
    const repJson = (await (await reportsJsonGet(reqFor("http://localhost:3000/api/reports?billingMonth=2026-12", ownerToken))).json()).data;
    expect(repJson.totalSalaries).toBe(400000);
    expect(repJson.utilityBillsSummary.proratedBilledPaise).toBe(100000);
    const rentTypeRow = repJson.collectionsByType.find((x) => x._id === "RENT_COLLECTION");
    expect(rentTypeRow?.total).toBe(800000); // T2 Dec checkout rent ONLY (reversed Warden claim subtracted!)

    // Dashboard includes monthly outflow metrics
    const dash = (await (await dashboardGet(reqFor("http://localhost:3000/api/dashboard", ownerToken))).json()).data;
    expect(dash.metrics.totalMonthlyOutflow).toBeDefined();

    // Deposit overview handles REFUND_PENDING with netRefund === 0 safely (doesn't fall back to netHeld!)
    await User.updateOne({ _id: t2.tenant._id }, { $set: { depositStatus: "REFUND_PENDING" } });
    await TenantStay.updateOne({ tenantId: t2.tenant._id }, { $set: { "checkoutSettlement.netRefund": 0 } });
    const depOv = await getDepositsOverview({ actor: owner });
    expect(depOv.summary.totalRefundPending).toBe(0);
  });
});
