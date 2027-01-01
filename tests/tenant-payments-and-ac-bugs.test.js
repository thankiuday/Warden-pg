import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import crypto from "crypto";
import mongoose from "mongoose";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth.js";
import { buildTenantStatement, createLedgerEntry } from "@/lib/ledger.js";
import { generateExportWorkbookBuffer } from "@/lib/excel.js";
import { GET as paymentSummaryGet } from "@/app/api/tenants/payment-summary/route.js";
import { POST as directAcPayPost } from "@/app/api/ac-bills/[id]/direct-pay/route.js";
import { GET as dashboardGet } from "@/app/api/dashboard/route.js";
import { checkoutTenant } from "@/lib/services/tenantLifecycleService.js";
import {
  AcBillPaymentClaim,
  Building,
  MeterReading,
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
    email: `u${Math.random().toString(36).slice(2, 7)}@example.com`,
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

describe("Tenant Payments Matrix & AC Sharing-Room Bug Fixes", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    await PgSettings.create({ singletonKey: "DEFAULT", pgName: "Test PG" });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("tracks 3-roommate sharing AC room accurately, suppresses reminders during pending review, blocks checkout on PENDING_VERIFICATION, fixes onboarding rent statement, and fixes direct-pay attribution", async () => {
    const owner = await createAuthedUser({ role: "OWNER", name: "Owner", phone: "9000900001" });
    const warden = await createAuthedUser({ role: "WARDEN", name: "Warden", phone: "9000900002" });
    const b1 = await Building.create({ name: "NR PG", code: "NR", utilityBillingCycle: "BI_MONTHLY" });
    const r103 = await Room.create({ buildingId: b1._id, floor: 1, roomNumber: "103", roomType: "AC", sharingType: "TRIPLE", baseRent: 950000 });
    const bedA = await RoomBed.create({ buildingId: b1._id, roomId: r103._id, floor: 1, roomNumber: "103", bedNumber: "A", roomType: "AC", sharingType: "TRIPLE", baseRent: 950000, status: "OCCUPIED" });
    const bedB = await RoomBed.create({ buildingId: b1._id, roomId: r103._id, floor: 1, roomNumber: "103", bedNumber: "B", roomType: "AC", sharingType: "TRIPLE", baseRent: 950000, status: "OCCUPIED" });
    const bedC = await RoomBed.create({ buildingId: b1._id, roomId: r103._id, floor: 1, roomNumber: "103", bedNumber: "C", roomType: "AC", sharingType: "TRIPLE", baseRent: 850000, status: "OCCUPIED" });

    const tA = await createAuthedUser({
      name: "Tushar Paid", phone: "9111111111", currentBuildingId: b1._id, currentBedId: bedA._id,
      buildingName: "NR PG", roomNumber: "103", bedNumber: "A", monthlyRent: 950000,
    });
    const tB = await createAuthedUser({
      name: "Uday Pending", phone: "9222222222", currentBuildingId: b1._id, currentBedId: bedB._id,
      buildingName: "NR PG", roomNumber: "103", bedNumber: "B", monthlyRent: 950000, securityDeposit: 950000, depositStatus: "HELD",
    });
    const tC = await createAuthedUser({
      name: "Jay Unpaid", phone: "9333333333", currentBuildingId: b1._id, currentBedId: bedC._id,
      buildingName: "NR PG", roomNumber: "103", bedNumber: "C", monthlyRent: 850000,
    });

    await RoomBed.updateOne({ _id: bedA._id }, { $set: { currentTenantId: tA.user._id } });
    await RoomBed.updateOne({ _id: bedB._id }, { $set: { currentTenantId: tB.user._id } });
    await RoomBed.updateOne({ _id: bedC._id }, { $set: { currentTenantId: tC.user._id } });

    // Onboarding rent for Tushar (NO PaymentClaim!) + deposit for Uday
    await createLedgerEntry({
      type: "RENT_COLLECTION", amount: 950000, direction: "CREDIT", accountBucket: "OWNER_UPI",
      tenantId: tA.user._id, buildingId: b1._id, billingMonth: "2027-01", createdBy: owner.user._id,
      description: "Initial rent received during onboarding for Tushar",
    });
    await createLedgerEntry({
      type: "DEPOSIT_RECEIPT", amount: 950000, direction: "CREDIT", accountBucket: "SECURITY_DEPOSIT",
      tenantId: tB.user._id, buildingId: b1._id, billingMonth: "2027-01", createdBy: owner.user._id,
      description: "Deposit held for Uday",
    });
    await createLedgerEntry({
      type: "ELECTRICITY_COLLECTION", amount: 46667, direction: "CREDIT", accountBucket: "OWNER_UPI",
      tenantId: tA.user._id, buildingId: b1._id, billingMonth: "2027-01", createdBy: owner.user._id,
      description: "AC share approved for Tushar — ACR-TEST-1",
    });

    const cycleBase = {
      buildingId: b1._id, buildingName: "NR PG", roomNumber: "103", billingMonth: "2027-01",
      cycleStart: new Date("2027-01-01T00:00:00Z"), cycleEnd: new Date("2027-01-31T23:59:59Z"), dueDate: new Date("2027-01-10T00:00:00Z"),
    };
    await Subscription.create({ ...cycleBase, tenantId: tA.user._id, bedNumber: "A", baseRent: 950000, totalAmount: 950000, paidAmount: 950000, status: "CLOSED" });
    await Subscription.create({ ...cycleBase, tenantId: tB.user._id, bedNumber: "B", baseRent: 950000, totalAmount: 950000, paidAmount: 0, status: "ACTIVE" });
    await Subscription.create({ ...cycleBase, tenantId: tC.user._id, bedNumber: "C", baseRent: 850000, totalAmount: 850000, paidAmount: 0, status: "ACTIVE" });
    // Orphan cycle from deleted tenant must be excluded from dashboard totals
    await Subscription.create({ ...cycleBase, tenantId: new mongoose.Types.ObjectId(), bedNumber: "Z", baseRent: 999900, totalAmount: 999900, paidAmount: 0, status: "OVERDUE" });

    // Sharing AC bill: Tushar PAID, Uday PENDING_VERIFICATION, Jay UNPAID
    const mr = await MeterReading.create({
      buildingId: b1._id, buildingName: "NR PG", roomId: r103._id, roomNumber: "103", billingMonth: "2027-01",
      periodStart: "2026-11", periodEnd: "2027-01", periodLabel: "Nov 2026–Jan 2027",
      previousReading: 0, currentReading: 140, unitsConsumed: 140, freeUnitsApplied: 0, billableUnits: 140,
      ratePerUnitPaise: 1000, totalBillPaise: 140000, status: "PARTIALLY_PAID", recordedBy: owner.user._id,
      // No photo uploaded — Excel MUST show "—" instead of a broken "View Photo" hyperlink!
      localPhotoPath: "", cloudinaryUrl: "",
      allocations: [
        { tenantId: tA.user._id, tenantName: "Tushar Paid", bedNumber: "A", shareRatio: 0.3333, amountPaise: 46667, status: "PAID", paidByTenantId: tA.user._id, paidByTenantName: "Tushar Paid", receiptNumber: "ACR-TEST-1" },
        { tenantId: tB.user._id, tenantName: "Uday Pending", bedNumber: "B", shareRatio: 0.3333, amountPaise: 46667, status: "PENDING_VERIFICATION" },
        { tenantId: tC.user._id, tenantName: "Jay Unpaid", bedNumber: "C", shareRatio: 0.3333, amountPaise: 46666, status: "UNPAID" },
      ],
    });
    await AcBillPaymentClaim.create({
      meterReadingId: mr._id, buildingId: b1._id, buildingName: "NR PG", roomNumber: "103", billingMonth: "2027-01",
      periodLabel: "Nov 2026–Jan 2027", payerTenantId: tA.user._id, payerTenantName: "Tushar Paid", paymentScope: "SELF",
      coveredTenantIds: [tA.user._id], coveredShares: [{ tenantId: tA.user._id, tenantName: "Tushar Paid", bedNumber: "A", amountPaise: 46667 }],
      amountPaidPaise: 46667, status: "APPROVED", receiptNumber: "ACR-TEST-1",
    });
    await AcBillPaymentClaim.create({
      meterReadingId: mr._id, buildingId: b1._id, buildingName: "NR PG", roomNumber: "103", billingMonth: "2027-01",
      periodLabel: "Nov 2026–Jan 2027", payerTenantId: tB.user._id, payerTenantName: "Uday Pending", paymentScope: "SELF",
      coveredTenantIds: [tB.user._id], coveredShares: [{ tenantId: tB.user._id, tenantName: "Uday Pending", bedNumber: "B", amountPaise: 46667 }],
      amountPaidPaise: 46667, status: "PENDING",
    });

    // 1. Onboarding rent fix in buildTenantStatement
    const tusharStmt = await buildTenantStatement(tA.user._id);
    expect(tusharStmt.summary.rentCollectedFromLedger).toBe(950000);
    expect(tusharStmt.summary.approvedPaymentsAmount).toBe(950000);
    expect(tusharStmt.summary.acUnpaidPaise).toBe(0);

    // 2. Unified GET /api/tenants/payment-summary RBAC + accuracy
    const tReq = new NextRequest("http://localhost:3000/api/tenants/payment-summary?range=month&billingMonth=2027-01", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${tA.token}` },
    });
    expect((await paymentSummaryGet(tReq)).status).toBe(403);

    const wReq = new NextRequest("http://localhost:3000/api/tenants/payment-summary?range=month&billingMonth=2027-01", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${warden.token}` },
    });
    const wData = (await (await paymentSummaryGet(wReq)).json()).data;
    expect(wData.tenants.every((t) => t.phone === "")).toBe(true);

    const oReq = new NextRequest("http://localhost:3000/api/tenants/payment-summary?range=month&billingMonth=2027-01", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${owner.token}` },
    });
    const oData = (await (await paymentSummaryGet(oReq)).json()).data;
    expect(oData.summary.fullyPaidCount).toBe(1);
    expect(oData.summary.pendingProofCount).toBe(1);
    expect(oData.summary.acUnpaidCount).toBe(1);

    const rowA = oData.tenants.find((x) => x.name === "Tushar Paid");
    const rowB = oData.tenants.find((x) => x.name === "Uday Pending");
    const rowC = oData.tenants.find((x) => x.name === "Jay Unpaid");
    expect(rowA.rent.status).toBe("PAID");
    expect(rowA.ac.status).toBe("PAID");
    expect(rowA.ac.bills[0].roomPaidCount).toBe(1);
    expect(rowA.ac.bills[0].roomTotalCount).toBe(3);

    expect(rowB.ac.status).toBe("PENDING_VERIFICATION");
    expect(rowB.whatsappUrl).toBe(""); // Reminder suppressed while proof is in review!

    expect(rowC.ac.status).toBe("UNPAID");
    expect(rowC.whatsappUrl).toContain("wa.me/919333333333");

    // 3. Checkout MUST block Uday because of PENDING_VERIFICATION AC proof (Option 1A)
    await expect(
      checkoutTenant({ actor: owner.user, tenantId: String(tB.user._id), data: { checkoutDate: "2027-01-10" } })
    ).rejects.toMatchObject({ errorCode: "PENDING_AC_PAYMENT", statusCode: 409 });
    expect((await User.findById(tB.user._id).lean()).status).toBe("ACTIVE");

    // 4. Dashboard separates Rent vs AC & ignores orphaned deleted-tenant subscription
    const dashReq = new NextRequest("http://localhost:3000/api/dashboard", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${owner.token}` },
    });
    const dash = (await (await dashboardGet(dashReq)).json()).data;
    expect(dash.metrics.rentCollectedMonth).toBe(950000);
    expect(dash.metrics.acCollectedMonth).toBe(46667);
    expect(dash.metrics.totalOutstandingRent).toBe(1800000); // orphan 999900 excluded!

    // 5. Excel export fixes: Room Progress ("1/3 paid (PARTIAL)"), no broken "View Photo", human Rent statuses, Proof Pending?
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await generateExportWorkbookBuffer({ dataset: "master", range: "all" })).buffer);

    const acSheet = wb.getWorksheet("AC Bills (By Tenant)");
    const acRows = [];
    acSheet.eachRow((row) => acRows.push(row.values));
    const acJoined = JSON.stringify(acRows);
    expect(acJoined).toContain("1/3 paid (PARTIAL)");
    expect(acJoined).not.toContain("View Photo"); // Empty localPhotoPath MUST NOT emit broken hyperlink!

    const oweJoined = [];
    wb.getWorksheet("Who Owes Money").eachRow((row) => oweJoined.push(row.values.join(" ")));
    expect(oweJoined.join("\n")).toContain("Review Proof First");

    const rcJoined = [];
    wb.getWorksheet("Rent Cycles").eachRow((row) => rcJoined.push(row.values.join(" ")));
    expect(rcJoined.join("\n")).toContain("PAID");
    expect(rcJoined.join("\n")).toContain("DUE");
    expect(rcJoined.join("\n")).not.toContain("CLOSED");

    // 6. Per-tenant direct-pay marks ONLY Jay as PAID (Uday stays PENDING_VERIFICATION)
    const payJayReq = new NextRequest(`http://localhost:3000/api/ac-bills/${mr._id}/direct-pay`, {
      method: "POST",
      headers: { cookie: `${SESSION_COOKIE_NAME}=${owner.token}`, "content-type": "application/json" },
      body: JSON.stringify({ paymentScope: "SELF", tenantId: String(tC.user._id), paymentMode: "CASH" }),
    });
    const payJayRes = await directAcPayPost(payJayReq, { params: Promise.resolve({ id: String(mr._id) }) });
    expect(payJayRes.status).toBe(201);
    const updatedMr = await MeterReading.findById(mr._id).lean();
    expect(updatedMr.status).toBe("PARTIALLY_PAID"); // Still NOT PAID because Uday is PENDING_VERIFICATION!
    expect(updatedMr.allocations.find((a) => String(a.tenantId) === String(tC.user._id)).status).toBe("PAID");
    expect(updatedMr.allocations.find((a) => String(a.tenantId) === String(tB.user._id)).status).toBe("PENDING_VERIFICATION");
  });
});
