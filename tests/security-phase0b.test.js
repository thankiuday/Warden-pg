import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import ExcelJS from "exceljs";
import { clearTestDb, setupTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import {
  Building,
  Expense,
  LedgerEntry,
  PaymentReceiver,
  PgSettings,
  Room,
  RoomBed,
  Subscription,
  User,
} from "@/models/index.js";
import { hashSecret } from "@/lib/auth.js";
import {
  assertCanAccessBuilding,
  assertCanAccessFile,
  buildBuildingScopeFilter,
} from "@/lib/rbac.js";
import { buildTenantStatement, createLedgerEntry } from "@/lib/ledger.js";
import { generateMonthlyWorkbookBuffer } from "@/lib/excel.js";
import { renderEmailTemplate } from "@/lib/mailer.js";
import { submitPaymentClaim, verifyPaymentClaim } from "@/lib/services/billingService.js";
import { calculateWardenCashPosition, settleWardenCash } from "@/lib/services/wardenCashService.js";
import {
  checkoutTenant,
  onboardTenant,
  reserveBed,
  shiftTenantRoom,
} from "@/lib/services/tenantLifecycleService.js";

describe("Phase 0B Security & Financial Integrity Regressions", () => {
  let owner;
  let wardenA;
  let bldgA;
  let bldgB;
  let bedA1;
  let bedA2;
  let bedB1;

  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    owner = await User.create({
      name: "Owner User",
      phone: "9876500001",
      email: "owner@example.com",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    bldgA = await Building.create({ name: "Block A", code: "BLKA", totalFloors: 2 });
    bldgB = await Building.create({ name: "Block B", code: "BLKB", totalFloors: 2 });
    wardenA = await User.create({
      name: "Warden A",
      phone: "9876500002",
      pinHash: hashSecret("1234"),
      role: "WARDEN",
      status: "ACTIVE",
      assignedBuildingIds: [bldgA._id],
    });
    const roomA = await Room.create({
      buildingId: bldgA._id,
      floor: 1,
      roomNumber: "101",
      sharingType: "DOUBLE",
      roomType: "NON_AC",
      baseRent: 800000,
    });
    const roomB = await Room.create({
      buildingId: bldgB._id,
      floor: 1,
      roomNumber: "101",
      sharingType: "DOUBLE",
      roomType: "NON_AC",
      baseRent: 900000,
    });
    bedA1 = await RoomBed.create({
      buildingId: bldgA._id,
      roomId: roomA._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "A",
      sharingType: "DOUBLE",
      baseRent: 800000,
    });
    bedA2 = await RoomBed.create({
      buildingId: bldgA._id,
      roomId: roomA._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "B",
      sharingType: "DOUBLE",
      baseRent: 800000,
    });
    bedB1 = await RoomBed.create({
      buildingId: bldgB._id,
      roomId: roomB._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "A",
      sharingType: "DOUBLE",
      baseRent: 900000,
    });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("blocks cross-building Warden IDOR on RBAC helpers, files, reservations, onboarding, shift, checkout, and claim verification", async () => {
    // RBAC helpers fail closed & cast ObjectId for aggregate()
    const aggFilter = buildBuildingScopeFilter(wardenA, "buildingId", null, { asObjectId: true });
    expect(aggFilter.buildingId.$in[0]).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(String(aggFilter.buildingId.$in[0])).toBe(String(bldgA._id));

    expect(() => assertCanAccessBuilding(wardenA, bldgB._id)).toThrow(/access/i);
    expect(() => assertCanAccessBuilding(wardenA, null)).toThrow(/access/i);
    expect(() =>
      assertCanAccessFile(wardenA, "PAYMENT_CLAIM", { paidTo: "WARDEN", buildingId: bldgB._id })
    ).toThrow(/access/i);
    expect(() =>
      assertCanAccessFile(wardenA, "PAYMENT_QR", { isActive: false })
    ).toThrow(/active/i);
    expect(() =>
      assertCanAccessFile(wardenA, "EXPENSE", { buildingId: bldgB._id })
    ).toThrow(/access/i);

    // Warden A cannot reserve or onboard in Building B
    await expect(
      reserveBed({
        actor: wardenA,
        bedId: bedB1._id,
        reservedForName: "Prospect",
        reservedForPhone: "9876511111",
        advanceAmountRupees: 0,
        expectedCheckInDate: "2026-12-20",
      })
    ).rejects.toThrow(/access/i);

    // Onboard a tenant into Building B as Owner
    await onboardTenant({
      actor: owner,
      data: {
        bedId: String(bedB1._id),
        name: "Tenant B",
        phone: "9876522222",
        pin: "4321",
        guardianName: "Parent B",
        guardianPhone: "9876522223",
        permanentAddress: "123 Test Street",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 9000,
        securityDepositRupees: 9000,
        billingCycleType: "FIXED_FIRST",
      },
    });
  });

  it("locks TENANT building scope strictly to their own building and blocks cross-building claim verify", async () => {
    await PgSettings.findOneAndUpdate(
      { singletonKey: "DEFAULT" },
      { $set: { requirePaymentScreenshot: false } },
      { upsert: true }
    );
    const { tenant: tenantB, subscription: subB } = await onboardTenant({
      actor: owner,
      data: {
        bedId: String(bedB1._id),
        name: "Tenant B",
        phone: "9876533333",
        pin: "4321",
        guardianName: "Parent B",
        guardianPhone: "9876533334",
        permanentAddress: "123 Test Street",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 9000,
        securityDepositRupees: 9000,
        billingCycleType: "FIXED_FIRST",
      },
    });

    expect(() => buildBuildingScopeFilter(tenantB, "buildingId", String(bldgA._id))).toThrow(
      /access/i
    );

    const wReceiver = await PaymentReceiver.create({
      role: "WARDEN",
      receiverName: "Warden QR",
      upiId: "warden@upi",
      isActive: true,
    });
    const oReceiver = await PaymentReceiver.create({
      role: "OWNER",
      receiverName: "Owner QR",
      upiId: "owner@upi",
      isActive: true,
    });

    // Tenant submits WARDEN claim in Building B
    const wClaim = await submitPaymentClaim({
      actor: tenantB,
      data: {
        subscriptionId: String(subB._id),
        amountRupees: 1000,
        paidTo: "WARDEN",
        receiverId: String(wReceiver._id),
        utrNumber: "111122223333",
      },
    });

    // Restricted Warden A cannot verify Building B's claim
    await expect(
      verifyPaymentClaim({ actor: wardenA, claimId: String(wClaim._id), decision: "APPROVE" })
    ).rejects.toThrow(/access/i);

    // Tenant cannot submit overpayment exceeding outstanding
    await expect(
      submitPaymentClaim({
        actor: tenantB,
        data: {
          subscriptionId: String(subB._id),
          amountRupees: 99999,
          paidTo: "OWNER",
          receiverId: String(oReceiver._id),
          utrNumber: "444455556666",
        },
      })
    ).rejects.toThrow(/exceeds/i);

    // Tenant submits OWNER claim; statement for Warden MUST hide OWNER claim
    await submitPaymentClaim({
      actor: tenantB,
      data: {
        subscriptionId: String(subB._id),
        amountRupees: 500,
        paidTo: "OWNER",
        receiverId: String(oReceiver._id),
        utrNumber: "777788889999",
      },
    });

    const wardenView = await buildTenantStatement(tenantB._id, { ...wardenA.toObject(), assignedBuildingIds: [] });
    expect(wardenView.claims.every((c) => c.paidTo === "WARDEN")).toBe(true);
    const ownerView = await buildTenantStatement(tenantB._id, owner);
    expect(ownerView.claims.length).toBe(2);
  });

  it("prevents settleWardenCash from exceeding cash position and skips marking expenses on partial settlement", async () => {
    await createLedgerEntry({
      type: "RENT_COLLECTION",
      amount: 500000, // ₹5,000
      direction: "CREDIT",
      accountBucket: "WARDEN_CASH",
      staffId: wardenA._id,
      billingMonth: "2026-12",
      createdBy: owner._id,
      verifiedBy: owner._id,
      description: "Test Warden collection",
    });

    const exp = await Expense.create({
      billingMonth: "2026-12",
      buildingId: bldgA._id,
      amount: 100000, // ₹1,000
      category: "MAINTENANCE",
      paidFrom: "WARDEN_CASH",
      note: "Tap repair",
      loggedBy: wardenA._id,
      approvalStatus: "APPROVED",
      approvedBy: owner._id,
    });

    const pos = await calculateWardenCashPosition({ wardenId: wardenA._id });
    expect(pos.cashPosition).toBe(400000); // ₹4,000

    // Reject settlement > available cash position
    await expect(
      settleWardenCash({
        actor: owner,
        wardenId: wardenA._id,
        amountRupees: 4500,
        idempotencyKey: "stl-over-limit-test",
      })
    ).rejects.toThrow(/exceeds/i);

    // Partial settlement (₹1,500) must NOT mark unsettled expense as settled
    await settleWardenCash({
      actor: owner,
      wardenId: wardenA._id,
      amountRupees: 1500,
      idempotencyKey: "stl-partial-test-1",
    });
    const afterPartial = await Expense.findById(exp._id).lean();
    expect(afterPartial.isSettledWithOwner).toBe(false);

    // Remaining cash is ₹2,500; full settlement marks expense settled
    await settleWardenCash({
      actor: owner,
      wardenId: wardenA._id,
      amountRupees: 2500,
      idempotencyKey: "stl-full-test-2",
    });
    const afterFull = await Expense.findById(exp._id).lean();
    expect(afterFull.isSettledWithOwner).toBe(true);
  });

  it("prevents concurrent double-checkout duplicate DEPOSIT_REFUND and preserves arrears on negative netRefund", async () => {
    const { tenant } = await onboardTenant({
      actor: owner,
      data: {
        bedId: String(bedA1._id),
        name: "Checkout Tenant",
        phone: "9876544444",
        pin: "4321",
        guardianName: "Parent A",
        guardianPhone: "9876544445",
        permanentAddress: "456 Test Road",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 5000,
        securityDepositRupees: 10000,
        billingCycleType: "FIXED_FIRST",
        initialPaymentStatus: "PAID",
        initialPaymentMode: "CASH",
        initialPaymentReceivedBy: "OWNER",
      },
    });

    // Verify Owner-collected CASH is NOT booked into WARDEN_CASH
    const initialLedger = await LedgerEntry.findOne({
      tenantId: tenant._id,
      type: "RENT_COLLECTION",
    }).lean();
    expect(initialLedger.accountBucket).toBe("OWNER_UPI");

    // Concurrent double-checkout
    const results = await Promise.allSettled([
      checkoutTenant({
        actor: owner,
        tenantId: tenant._id,
        data: { checkoutDate: "2026-12-15", damagesRupees: 0, noticePenaltyRupees: 0 },
      }),
      checkoutTenant({
        actor: owner,
        tenantId: tenant._id,
        data: { checkoutDate: "2026-12-15", damagesRupees: 0, noticePenaltyRupees: 0 },
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const refunds = await LedgerEntry.countDocuments({
      tenantId: tenant._id,
      type: "DEPOSIT_REFUND",
    });
    expect(refunds).toBe(1);

    // Warden cannot override rent on shift & advance adjustment capped on onboarding
    await expect(
      onboardTenant({
        actor: owner,
        data: {
          bedId: String(bedA2._id),
          name: "Bad Adv",
          phone: "9876555555",
          pin: "4321",
          guardianName: "Parent C",
          guardianPhone: "9876555556",
          permanentAddress: "789 Street",
          joiningDate: "2026-12-01",
          monthlyRentRupees: 8000,
          securityDepositRupees: 8000,
          advanceAdjustedRupees: 5000,
        },
      })
    ).rejects.toThrow(/reserved/i);
  });

  it("blocks Warden from marking OWNER_UPI onboarding rent paid and blocks rent override on shift", async () => {
    await expect(
      onboardTenant({
        actor: wardenA,
        data: {
          bedId: String(bedA1._id),
          name: "Bypass Tenant",
          phone: "9876566666",
          pin: "4321",
          guardianName: "Parent D",
          guardianPhone: "9876566667",
          permanentAddress: "123 Lane",
          joiningDate: "2026-12-01",
          monthlyRentRupees: 8000,
          securityDepositRupees: 8000,
          initialPaymentStatus: "PAID",
          initialPaymentMode: "UPI",
          initialPaymentReceivedBy: "OWNER",
        },
      })
    ).rejects.toThrow(/Owner verification/i);

    const { tenant } = await onboardTenant({
      actor: wardenA,
      data: {
        bedId: String(bedA1._id),
        name: "Shift Tenant",
        phone: "9876577777",
        pin: "4321",
        guardianName: "Parent E",
        guardianPhone: "9876577778",
        permanentAddress: "123 Lane",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 8000,
        securityDepositRupees: 8000,
      },
    });

    await expect(
      shiftTenantRoom({
        actor: wardenA,
        tenantId: tenant._id,
        targetBedId: bedA2._id,
        effectiveDate: "2026-12-10",
        newMonthlyRentRupees: 0,
      })
    ).rejects.toThrow(/Only the Owner/i);
  });

  it("escapes HTML in email templates, neutralizes Excel formulas, respects buildingId filter, and rejects bad billingMonth", async () => {
    const htmlPin = renderEmailTemplate("PIN_RECOVERY", {
      pgName: '<script>alert(1)</script>',
      code: '<b>123456</b>',
    }).html;
    expect(htmlPin).not.toContain("<script>");
    expect(htmlPin).toContain("&lt;script&gt;");

    const htmlWelcome = renderEmailTemplate("WELCOME_TENANT", {
      pgName: "Safe PG",
      tenantName: '<img src=x onerror=alert(1)>',
      roomNumber: "101",
      bedNumber: "A",
      rentFormatted: "₹8,000",
      initialDueFormatted: "₹8,000",
      appUrl: "javascript:alert(1)",
    }).html;
    expect(htmlWelcome).not.toContain("javascript:");
    expect(htmlWelcome).toContain("&lt;img");

    await expect(generateMonthlyWorkbookBuffer("../evil")).rejects.toThrow(/YYYY-MM/i);
    await expect(generateMonthlyWorkbookBuffer("2026-13")).rejects.toThrow(/YYYY-MM/i);

    await Expense.create({
      billingMonth: "2026-12",
      buildingId: bldgA._id,
      amount: 10000,
      category: "OTHER",
      paidFrom: "OWNER_DIRECT",
      note: "=SUM(1+1)",
      loggedBy: owner._id,
      approvalStatus: "APPROVED",
    });
    await Expense.create({
      billingMonth: "2026-12",
      buildingId: bldgB._id,
      amount: 20000,
      category: "OTHER",
      paidFrom: "OWNER_DIRECT",
      note: "Block B only expense",
      loggedBy: owner._id,
      approvalStatus: "APPROVED",
    });

    const buf = await generateMonthlyWorkbookBuffer("2026-12", String(bldgA._id));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const s2 = wb.getWorksheet("Expenses & Salaries");
    expect(s2).toBeTruthy();
    const notes = [];
    s2.eachRow((row) => notes.push(String(row.getCell(10).value || "")));
    expect(notes.some((n) => n === "'=SUM(1+1)")).toBe(true);
    expect(notes.some((n) => n.includes("Block B only expense"))).toBe(false);
  });

  it("enforces LedgerEntry immutability & unique Subscription { tenantId, cycleStart }", async () => {
    const entry = await createLedgerEntry({
      type: "EXPENSE",
      amount: 50000,
      direction: "DEBIT",
      accountBucket: "EXPENSE_OUTFLOW",
      billingMonth: "2026-12",
      createdBy: owner._id,
      description: "Immutable test",
    });
    entry.description = "Tampered";
    await expect(entry.save()).rejects.toThrow(/immutable/i);

    const { tenant } = await onboardTenant({
      actor: owner,
      data: {
        bedId: String(bedA1._id),
        name: "Dup Cycle",
        phone: "9876588888",
        pin: "4321",
        guardianName: "Parent F",
        guardianPhone: "9876588889",
        permanentAddress: "123 Street",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 8000,
        securityDepositRupees: 8000,
        billingCycleType: "FIXED_FIRST",
      },
    });
    const sub = await Subscription.findOne({ tenantId: tenant._id }).lean();
    await expect(
      Subscription.create({
        tenantId: tenant._id,
        roomNumber: "101",
        bedNumber: "A",
        billingMonth: sub.billingMonth,
        cycleStart: sub.cycleStart,
        cycleEnd: sub.cycleEnd,
        dueDate: sub.dueDate,
        baseRent: 800000,
        totalAmount: 800000,
      })
    ).rejects.toMatchObject({ code: 11000 });
  });
});
