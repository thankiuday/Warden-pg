import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret } from "@/lib/auth.js";
import { reverseLedgerEntry } from "@/lib/ledger.js";
import {
  checkoutTenant,
  onboardTenant,
  reserveBed,
  shiftTenantRoom,
} from "@/lib/services/tenantLifecycleService.js";
import { submitPaymentClaim, verifyPaymentClaim } from "@/lib/services/billingService.js";
import {
  calculateWardenCashPosition,
  settleWardenCash,
} from "@/lib/services/wardenCashService.js";
import {
  Expense,
  LedgerEntry,
  PaymentClaim,
  PaymentReceiver,
  RoomBed,
  Subscription,
  TenantStay,
  User,
} from "@/models/index.js";

describe("Database Integrity, Concurrency & Ledger Lifecycle", () => {
  let owner;
  let warden;

  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    owner = await User.create({
      name: "Owner",
      phone: "9999999991",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    warden = await User.create({
      name: "Warden",
      phone: "9999999992",
      pinHash: hashSecret("1234"),
      role: "WARDEN",
      status: "ACTIVE",
    });
    await PaymentReceiver.create([
      { role: "OWNER", receiverName: "Owner PG", upiId: "owner@upi", isActive: true },
      { role: "WARDEN", receiverName: "Warden PG", upiId: "warden@upi", isActive: true },
    ]);
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("prevents concurrent double reservation of the same bed", async () => {
    const bed = await RoomBed.create({
      floor: 1,
      roomNumber: "101",
      bedNumber: "A",
      sharingType: "DOUBLE",
      baseRent: 800000,
      status: "VACANT",
    });

    const results = await Promise.allSettled([
      reserveBed({
        actor: owner,
        bedId: bed._id,
        reservedForName: "Person 1",
        reservedForPhone: "9111111111",
        advanceAmountRupees: 1000,
        expectedCheckInDate: "2026-12-20",
      }),
      reserveBed({
        actor: warden,
        bedId: bed._id,
        reservedForName: "Person 2",
        reservedForPhone: "9222222222",
        advanceAmountRupees: 1000,
        expectedCheckInDate: "2026-12-20",
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect(rejected[0].reason.errorCode).toBe("BED_CONFLICT");
  });

  it("prevents duplicate UTR, enforces atomic claim approval, and keeps ledger immutable", async () => {
    const bed = await RoomBed.create({
      floor: 1,
      roomNumber: "102",
      bedNumber: "A",
      sharingType: "SINGLE",
      baseRent: 900000,
      status: "VACANT",
    });

    const onboarded = await onboardTenant({
      actor: owner,
      data: {
        bedId: String(bed._id),
        name: "Rohan Kumar",
        phone: "9888888881",
        email: "rohan@example.com",
        pin: "4321",
        guardianName: "Suresh Kumar",
        guardianPhone: "9888888880",
        permanentAddress: "Patna, Bihar",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 9000,
        securityDepositRupees: 9000,
        billingCycleType: "FIXED_FIRST",
      },
    });

    const tenant = onboarded.tenant;
    const sub = onboarded.subscription;

    // Require screenshot disabled for pure data test or pass buffer
    const fakePng = {
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        "base64"
      ),
    };

    const claim = await submitPaymentClaim({
      actor: tenant,
      data: {
        subscriptionId: String(sub._id),
        amountRupees: 4500, // Partial payment
        paidTo: "OWNER",
        utrNumber: "123456789012",
      },
      file: fakePng,
    });

    // Pending claim must NOT mark subscription paid
    const subAfterSubmit = await Subscription.findById(sub._id);
    expect(subAfterSubmit.paidAmount).toBe(0);

    // Duplicate UTR blocked
    await expect(
      submitPaymentClaim({
        actor: tenant,
        data: {
          subscriptionId: String(sub._id),
          amountRupees: 4500,
          paidTo: "OWNER",
          utrNumber: "123456789012",
        },
        file: fakePng,
      })
    ).rejects.toThrow(/already been submitted/i);

    // Warden CANNOT approve Owner QR claim
    await expect(
      verifyPaymentClaim({ actor: warden, claimId: String(claim._id), decision: "APPROVE" })
    ).rejects.toThrow(/Wardens cannot verify/i);

    // Concurrent Owner approval -> exactly 1 succeeds
    const approvals = await Promise.allSettled([
      verifyPaymentClaim({ actor: owner, claimId: String(claim._id), decision: "APPROVE" }),
      verifyPaymentClaim({ actor: owner, claimId: String(claim._id), decision: "APPROVE" }),
    ]);

    expect(approvals.filter((a) => a.status === "fulfilled").length).toBe(1);
    expect(approvals.filter((a) => a.status === "rejected").length).toBe(1);

    const subAfterApprove = await Subscription.findById(sub._id);
    expect(subAfterApprove.paidAmount).toBe(450000);
    expect(subAfterApprove.status).not.toBe("CLOSED");

    const ledgerEntries = await LedgerEntry.find({ claimId: claim._id });
    expect(ledgerEntries.length).toBe(1);

    // Ledger immutability check
    await expect(
      LedgerEntry.updateOne({ _id: ledgerEntries[0]._id }, { $set: { amount: 1 } })
    ).rejects.toThrow(/immutable/i);

    // Reversal entry + duplicate reversal guard
    await reverseLedgerEntry({
      originalEntryId: ledgerEntries[0]._id,
      actorId: owner._id,
      reason: "Test reversal",
    });
    await expect(
      reverseLedgerEntry({
        originalEntryId: ledgerEntries[0]._id,
        actorId: owner._id,
        reason: "Duplicate reversal",
      })
    ).rejects.toThrow(/already been reversed/i);
  });

  it("computes Warden cash position from verified transactions & prevents duplicate settlement", async () => {
    const bed = await RoomBed.create({
      floor: 1,
      roomNumber: "103",
      bedNumber: "A",
      sharingType: "DOUBLE",
      baseRent: 700000,
      status: "VACANT",
    });

    const { tenant, subscription } = await onboardTenant({
      actor: warden,
      data: {
        bedId: String(bed._id),
        name: "Vikram",
        phone: "9777777771",
        pin: "2222",
        guardianName: "Raj",
        guardianPhone: "9777777770",
        permanentAddress: "Jaipur",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 7000,
        securityDepositRupees: 7000,
        billingCycleType: "FIXED_FIRST",
      },
    });

    const fakePng = {
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        "base64"
      ),
    };

    const wClaim = await submitPaymentClaim({
      actor: tenant,
      data: {
        subscriptionId: String(subscription._id),
        amountRupees: 7000,
        paidTo: "WARDEN",
        utrNumber: "998877665544",
      },
      file: fakePng,
    });

    await verifyPaymentClaim({ actor: warden, claimId: String(wClaim._id), decision: "APPROVE" });

    // Approved Warden Cash Expense of ₹1,500
    await Expense.create({
      billingMonth: "2026-12",
      amount: 150000,
      category: "WATER_UTILITIES",
      paidFrom: "WARDEN_CASH",
      note: "Water tanker",
      loggedBy: warden._id,
      approvalStatus: "APPROVED",
      approvedBy: owner._id,
    });

    const pos = await calculateWardenCashPosition();
    expect(pos.approvedWardenCollections).toBe(700000);
    expect(pos.approvedWardenExpenses).toBe(150000);
    expect(pos.cashPosition).toBe(550000);

    await settleWardenCash({
      actor: owner,
      amountRupees: 5500,
      idempotencyKey: "stl-key-1",
      referenceNumber: "STL-REF-1",
    });

    // Duplicate settlement blocked
    await expect(
      settleWardenCash({
        actor: owner,
        amountRupees: 5500,
        idempotencyKey: "stl-key-1",
        referenceNumber: "STL-REF-2",
      })
    ).rejects.toThrow(/already recorded/i);

    const posAfter = await calculateWardenCashPosition();
    expect(posAfter.cashPosition).toBe(0);
  });

  it("executes room shifting & checkout while preserving history and releasing beds", async () => {
    const bed1 = await RoomBed.create({
      floor: 1,
      roomNumber: "201",
      bedNumber: "A",
      sharingType: "DOUBLE",
      baseRent: 800000,
      status: "VACANT",
    });
    const bed2 = await RoomBed.create({
      floor: 2,
      roomNumber: "202",
      bedNumber: "B",
      sharingType: "SINGLE",
      baseRent: 1100000,
      status: "VACANT",
    });

    const { tenant } = await onboardTenant({
      actor: owner,
      data: {
        bedId: String(bed1._id),
        name: "Ankit",
        phone: "9666666661",
        pin: "5678",
        guardianName: "Mohan",
        guardianPhone: "9666666660",
        permanentAddress: "Pune",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 8000,
        securityDepositRupees: 10000,
        billingCycleType: "FIXED_FIRST",
      },
    });

    await shiftTenantRoom({
      actor: owner,
      tenantId: tenant._id,
      targetBedId: bed2._id,
      effectiveDate: "2026-12-16",
      newMonthlyRentRupees: 11000,
      reason: "Upgraded to single room",
    });

    const oldBedAfterShift = await RoomBed.findById(bed1._id);
    const newBedAfterShift = await RoomBed.findById(bed2._id);
    expect(oldBedAfterShift.status).toBe("VACANT");
    expect(newBedAfterShift.status).toBe("OCCUPIED");
    expect(String(newBedAfterShift.currentTenantId)).toBe(String(tenant._id));

    const stays = await TenantStay.find({ tenantId: tenant._id });
    expect(stays.length).toBe(2);

    const co = await checkoutTenant({
      actor: owner,
      tenantId: tenant._id,
      data: {
        checkoutDate: "2026-12-31",
        advanceAdjustmentRupees: 0,
        damagesRupees: 500,
        noticePenaltyRupees: 0,
        refundUtr: "REFUND12345",
      },
    });

    expect(co.tenant.status).toBe("CHECKED_OUT");
    const bed2AfterCo = await RoomBed.findById(bed2._id);
    expect(bed2AfterCo.status).toBe("VACANT");
    expect(bed2AfterCo.currentTenantId).toBeNull();
  });
});
