import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { encryptSensitive, hashSecret, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth.js";
import { createLedgerEntry } from "@/lib/ledger.js";
import { generateExportWorkbookBuffer, generateMonthlyWorkbookBuffer } from "@/lib/excel.js";
import { GET as reportsGet } from "@/app/api/reports/route.js";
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

async function readWorkbook(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
}

describe("Complete Admin Excel Export System (v2 — Ledger Source of Truth)", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    await PgSettings.create({ singletonKey: "DEFAULT", pgName: "Excel PG" });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("generates all 11 tabs, counts onboarding rent without PaymentClaim, reconciles deposits from Ledger, separates orphan cycles, prorates multi-month electricity, and never leaks secrets", async () => {
    const owner = await createAuthedUser({ role: "OWNER", name: "Owner", phone: "9000900001" });
    const warden = await createAuthedUser({ role: "WARDEN", name: "Warden", phone: "9000900002" });
    const b1 = await Building.create({ name: "Alpha Wing", code: "AW", utilityBillingCycle: "BI_MONTHLY" });
    const b2 = await Building.create({ name: "Beta Wing", code: "BW", utilityBillingCycle: "MONTHLY" });

    const r1 = await Room.create({ buildingId: b1._id, floor: 1, roomNumber: "101", roomType: "AC", sharingType: "DOUBLE", baseRent: 800000 });
    const bedA = await RoomBed.create({ buildingId: b1._id, roomId: r1._id, floor: 1, roomNumber: "101", bedNumber: "A", roomType: "AC", sharingType: "DOUBLE", baseRent: 800000, status: "OCCUPIED" });
    await RoomBed.create({ buildingId: b1._id, roomId: r1._id, floor: 1, roomNumber: "101", bedNumber: "B", roomType: "AC", sharingType: "DOUBLE", baseRent: 800000, status: "VACANT" });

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
      // Deliberately stale status to verify Ledger reconciliation fixes it!
      depositStatus: "NOT_APPLICABLE",
      joiningDate: new Date("2026-11-01T00:00:00Z"),
    });
    const tB = await createAuthedUser({
      name: "Bob Former",
      phone: "9222222222",
      status: "CHECKED_OUT",
      currentBuildingId: b2._id,
      buildingName: "Beta Wing",
      roomNumber: "201",
      bedNumber: "B",
    });

    // Onboarding deposit + onboarding rent (NO PaymentClaim doc!)
    await createLedgerEntry({
      type: "DEPOSIT_RECEIPT", amount: 1600000, direction: "CREDIT", accountBucket: "SECURITY_DEPOSIT",
      tenantId: tA.user._id, buildingId: b1._id, billingMonth: "2026-11", createdBy: owner.user._id, description: "Onboarding deposit",
    });
    await createLedgerEntry({
      type: "RENT_COLLECTION", amount: 800000, direction: "CREDIT", accountBucket: "OWNER_UPI",
      tenantId: tA.user._id, buildingId: b1._id, billingMonth: "2026-11", createdBy: owner.user._id, description: "Initial rent received during onboarding",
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
    // Orphan subscription from a permanently deleted tenant
    await Subscription.create({
      tenantId: new (await import("mongoose")).default.Types.ObjectId(),
      buildingId: b1._id, buildingName: "Alpha Wing", roomNumber: "101", bedNumber: "A",
      billingMonth: "2027-01", cycleStart: new Date("2027-01-01T00:00:00Z"), cycleEnd: new Date("2027-01-31T23:59:59Z"), dueDate: new Date("2027-01-05T00:00:00Z"),
      baseRent: 950000, totalAmount: 950000, paidAmount: 0, status: "ACTIVE",
    });

    await BuildingUtilityBill.create({
      buildingId: b1._id, buildingName: "Alpha Wing", billingCycle: "BI_MONTHLY", periodStart: "2026-11", periodEnd: "2027-01", periodLabel: "Nov 2026–Jan 2027",
      totalUnits: 1000, billAmountPaise: 900000, status: "PAID", recordedBy: owner.user._id,
    });
    const mr = await MeterReading.create({
      buildingId: b1._id, buildingName: "Alpha Wing", roomNumber: "101", billingMonth: "2027-01", periodLabel: "Nov 2026–Jan 2027",
      previousReading: 100, currentReading: 150, unitsConsumed: 50, freeUnitsApplied: 0, billableUnits: 50, ratePerUnitPaise: 1000, totalBillPaise: 50000,
      status: "SENT", recordedBy: owner.user._id,
      allocations: [
        { tenantId: tA.user._id, tenantName: "Alice Active", bedNumber: "A", shareRatio: 0.5, amountPaise: 25000, status: "UNPAID" },
        { tenantId: tB.user._id, tenantName: "Bob Former", bedNumber: "B", shareRatio: 0.5, amountPaise: 25000, status: "PAID", paidByTenantName: "Bob Former" },
      ],
    });
    await AcBillPaymentClaim.create({
      meterReadingId: mr._id, buildingId: b1._id, buildingName: "Alpha Wing", roomNumber: "101", billingMonth: "2027-01", periodLabel: "Nov 2026–Jan 2027",
      payerTenantId: tB.user._id, payerTenantName: "Bob Former", paymentScope: "SELF", coveredTenantIds: [tB.user._id],
      coveredShares: [{ tenantId: tB.user._id, tenantName: "Bob Former", bedNumber: "B", amountPaise: 25000 }],
      amountPaidPaise: 25000, status: "APPROVED", receiptNumber: "ACR-TEST-1",
    });

    await Expense.create({ buildingId: b1._id, buildingName: "Alpha Wing", billingMonth: "2027-01", amount: 150000, category: "MAINTENANCE", note: "Fan repair", loggedBy: owner.user._id, approvalStatus: "APPROVED" });
    const staff = await StaffContact.create({ name: "Ramesh", role: "COOK", callNumber: "9999911111", buildingId: b1._id });
    await StaffSalaryPayment.create({ staffId: staff._id, staffName: "Ramesh", staffRole: "COOK", buildingId: b1._id, billingMonth: "2027-01", amountPaise: 100000, recordedBy: owner.user._id });
    await Ticket.create({ ticketCode: "TKT-1", tenantId: tA.user._id, tenantName: "Alice Active", buildingId: b1._id, roomNumber: "101", bedNumber: "A", monthKey: "2027-01", category: "MAINTENANCE", subject: "Tap leak", description: "Fix tap", status: "RESOLVED", rating: 5 });

    // 1. All-time Master Workbook has all 11 tabs
    const masterWb = await readWorkbook((await generateExportWorkbookBuffer({ dataset: "master", range: "all" })).buffer);
    expect(masterWb.worksheets.map((w) => w.name)).toEqual([
      "Business Summary",
      "Who Owes Money",
      "Tenants Master",
      "Building Electricity",
      "Rent Cycles",
      "Rent Payments",
      "AC Bills (By Tenant)",
      "AC Payments Log",
      "Expenses & Salaries",
      "Checkouts & Deposits",
      "Tickets & Ops",
    ]);

    // Verify Business Summary accuracy (onboarding rent counted, orphan excluded, deposit reconciled!)
    const summary = masterWb.getWorksheet("Business Summary");
    expect(summary.getCell("B7").value).toBe(16000); // Active rent billed (Nov 8k + Jan 8k; orphan 9.5k excluded!)
    expect(summary.getCell("B8").value).toBe(8000); // Onboarding rent collected via LedgerEntry!
    expect(summary.getCell("B9").value).toBe(8000); // Outstanding (Jan 8k; orphan 9.5k excluded!)
    expect(summary.getCell("B19").value).toBe(16000); // Reconciled Deposit Held despite stale user.depositStatus!
    expect(summary.getCell("B17").value?.formula).toBe("(B8+B11)-(B13+B15+B16)"); // True Cash Profit formula

    // Who Owes Money includes Alice Active with Rent 8000 + AC 250 + WhatsApp hyperlink
    const oweSheet = masterWb.getWorksheet("Who Owes Money");
    let foundAliceWa = false;
    oweSheet.eachRow((row) => {
      if (row.getCell(2).value === "Alice Active") {
        expect(row.getCell(6).value).toBe(8000);
        expect(row.getCell(7).value).toBe(250);
        expect(row.getCell(11).value?.hyperlink).toContain("https://wa.me/919111111111");
        foundAliceWa = true;
      }
    });
    expect(foundAliceWa).toBe(true);

    // Rent Payments includes onboarding rent (NOT empty!)
    const rpText = [];
    masterWb.getWorksheet("Rent Payments").eachRow((row) => rpText.push(row.values.join(" ")));
    expect(rpText.join("\n")).toContain("ONBOARDING / DIRECT");

    // Tenants Master includes both tenants, reconciled HELD status, and zero leaked secrets
    const tenantText = [];
    masterWb.getWorksheet("Tenants Master").eachRow((row) => tenantText.push(row.values.join(" ")));
    const jt = tenantText.join("\n");
    expect(jt).toContain("Alice Active");
    expect(jt).toContain("Bob Former");
    expect(jt).toContain("HELD");
    expect(jt).toContain("XXXXXXXX-7777");
    expect(jt).not.toContain("999988887777");
    expect(jt).not.toContain(secretPinHash);

    // Building Electricity prorates 9000 across 3 months (3000 each!)
    const elecSheet = masterWb.getWorksheet("Building Electricity");
    let sawProrated3000 = false;
    elecSheet.eachRow((row) => {
      if (row.getCell(1).value === "2026-12" && row.getCell(2).value === 3000) sawProrated3000 = true;
    });
    expect(sawProrated3000).toBe(true);

    // 2. Single-sheet Combined Master Log includes onboarding rent & deposit
    const flatWb = await readWorkbook((await generateExportWorkbookBuffer({ dataset: "combined_flat", range: "all" })).buffer);
    expect(flatWb.worksheets).toHaveLength(1);
    const flatText = [];
    flatWb.worksheets[0].eachRow((row) => flatText.push(row.values.join(" ")));
    expect(flatText.join("\n")).toContain("ONBOARDING");
    expect(flatText.join("\n")).toContain("DEPOSIT_RECEIPT");

    // 3. Individual exports
    const rentWb = await readWorkbook((await generateExportWorkbookBuffer({ dataset: "rent", range: "all" })).buffer);
    expect(rentWb.worksheets.map((w) => w.name)).toEqual(["Who Owes Money", "Rent Cycles", "Rent Payments"]);

    // 4. API RBAC
    const wReq = new NextRequest("http://localhost:3000/api/reports?format=xlsx&dataset=master&range=all", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${warden.token}` },
    });
    expect((await reportsGet(wReq)).status).toBe(403);

    const oReq = new NextRequest("http://localhost:3000/api/reports?format=xlsx&dataset=combined_flat&range=all", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${owner.token}` },
    });
    expect((await reportsGet(oReq)).status).toBe(200);

    // 5. Backward-compatible monthly export
    expect((await generateMonthlyWorkbookBuffer("2027-01")).length).toBeGreaterThan(1000);
  });
});
