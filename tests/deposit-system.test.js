import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret } from "@/lib/auth.js";
import {
  onboardTenant,
  checkoutTenant,
} from "@/lib/services/tenantLifecycleService.js";
import {
  collectTenantDeposit,
  getDepositsOverview,
  refundTenantDeposit,
} from "@/lib/services/depositService.js";
import { buildTenantStatement } from "@/lib/ledger.js";
import {
  Building,
  LedgerEntry,
  PgSettings,
  RoomBed,
  User,
} from "@/models/index.js";

async function seedBase() {
  const building = await Building.create({
    name: "Sunrise PG",
    code: "SUN",
    totalFloors: 2,
    genderPolicy: "CO_LIVING",
  });

  const owner = await User.create({
    name: "Owner One",
    phone: "9876543210",
    pinHash: hashSecret("1234"),
    role: "OWNER",
    status: "ACTIVE",
  });

  const warden = await User.create({
    name: "Warden One",
    phone: "9876543211",
    pinHash: hashSecret("1234"),
    role: "WARDEN",
    status: "ACTIVE",
    assignedBuildingIds: [building._id],
  });

  const bed1 = await RoomBed.create({
    buildingId: building._id,
    buildingName: building.name,
    floor: 1,
    roomNumber: "101",
    bedNumber: "A",
    sharingType: "DOUBLE",
    roomType: "NON_AC",
    baseRent: 800000,
    status: "VACANT",
  });

  const bed2 = await RoomBed.create({
    buildingId: building._id,
    buildingName: building.name,
    floor: 1,
    roomNumber: "101",
    bedNumber: "B",
    sharingType: "DOUBLE",
    roomType: "NON_AC",
    baseRent: 800000,
    status: "VACANT",
  });

  return { building, owner, warden, bed1, bed2 };
}

function baseOnboardPayload(bedId, phone, overrides = {}) {
  return {
    bedId: String(bedId),
    name: "Rahul Sharma",
    phone,
    email: "",
    pin: "4321",
    guardianName: "Ramesh Sharma",
    guardianPhone: "9876500000",
    permanentAddress: "Jaipur, Rajasthan",
    joiningDate: "2027-01-01",
    monthlyRentRupees: 8000,
    securityDepositRupees: 9000,
    billingCycleType: "ROLLING_ANNIVERSARY",
    initialPaymentStatus: "PAID",
    initialPaymentMode: "UPI",
    initialPaymentReceivedBy: "OWNER",
    ...overrides,
  };
}

describe("Per-Tenant Security Deposit System", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it("allows collecting a per-tenant deposit even when global PG default is OFF, and skipping when default is ON", async () => {
    const { owner, bed1, bed2 } = await seedBase();

    // Global default OFF
    await PgSettings.create({
      key: "default",
      securityDepositEnabled: false,
      defaultSecurityDepositMonths: 0,
    });

    const { tenant: t1 } = await onboardTenant({
      actor: owner,
      data: baseOnboardPayload(bed1._id, "9123456780", {
        collectDeposit: true,
        securityDepositRupees: 9000,
        depositCollectedNow: true,
        depositPaymentMode: "UPI",
        depositReceivedBy: "OWNER",
        depositTerms: "Refundable after 30-day notice",
      }),
    });

    expect(t1.securityDeposit).toBe(900000);
    expect(t1.depositStatus).toBe("HELD");
    expect(t1.depositTerms).toBe("Refundable after 30-day notice");

    const receipt = await LedgerEntry.findOne({
      tenantId: t1._id,
      type: "DEPOSIT_RECEIPT",
      accountBucket: "SECURITY_DEPOSIT",
    }).lean();
    expect(receipt).toBeTruthy();
    expect(receipt.amount).toBe(900000);

    // Now global default ON, but Owner opts OUT for tenant 2
    await PgSettings.updateOne(
      { key: "default" },
      { $set: { securityDepositEnabled: true, defaultSecurityDepositMonths: 1 } }
    );

    const { tenant: t2 } = await onboardTenant({
      actor: owner,
      data: baseOnboardPayload(bed2._id, "9123456781", {
        name: "No Deposit Tenant",
        collectDeposit: false,
        securityDepositRupees: 0,
      }),
    });

    expect(t2.securityDeposit).toBe(0);
    expect(t2.depositStatus).toBe("NOT_APPLICABLE");
    const t2Receipt = await LedgerEntry.findOne({
      tenantId: t2._id,
      type: "DEPOSIT_RECEIPT",
    }).lean();
    expect(t2Receipt).toBeNull();
  });

  it("supports Collect Later at onboarding and lets Warden record receipt tagged WARDEN, but blocks Warden refunds", async () => {
    const { owner, warden, bed1 } = await seedBase();
    await PgSettings.create({ key: "default", securityDepositEnabled: true });

    const { tenant } = await onboardTenant({
      actor: owner,
      data: baseOnboardPayload(bed1._id, "9123456782", {
        collectDeposit: true,
        securityDepositRupees: 9000,
        depositCollectedNow: false,
      }),
    });

    expect(tenant.depositStatus).toBe("PENDING_COLLECTION");
    const preEntry = await LedgerEntry.findOne({
      tenantId: tenant._id,
      type: "DEPOSIT_RECEIPT",
    }).lean();
    expect(preEntry).toBeNull();

    // Warden collects deposit later (even if payload tries OWNER, service forces WARDEN)
    const colRes = await collectTenantDeposit({
      actor: warden,
      tenantId: String(tenant._id),
      data: {
        amountRupees: 9000,
        paymentMode: "CASH",
        receivedBy: "OWNER",
        paymentRef: "CASH-REC-01",
      },
    });

    expect(colRes.tenant.depositStatus).toBe("HELD");
    expect(colRes.tenant.depositReceivedBy).toBe("WARDEN");

    const postEntry = await LedgerEntry.findOne({
      tenantId: tenant._id,
      type: "DEPOSIT_RECEIPT",
    }).lean();
    expect(postEntry.amount).toBe(900000);
    expect(postEntry.description).toContain("by WARDEN");

    // Checkout with Pay Later (refundPending)
    const coRes = await checkoutTenant({
      actor: owner,
      tenantId: String(tenant._id),
      data: {
        checkoutDate: "2027-01-20",
        advanceAdjustmentRupees: 0,
        damagesRupees: 1500,
        noticePenaltyRupees: 0,
        refundPaidNow: false,
      },
    });

    expect(coRes.settlement.netRefund).toBe(750000);
    expect(coRes.settlement.retainedDeductions).toBe(150000);
    expect(coRes.settlement.refundStatus).toBe("PENDING");
    expect(coRes.tenant.depositStatus).toBe("REFUND_PENDING");

    // Warden CANNOT mark refund paid
    await expect(
      refundTenantDeposit({
        actor: warden,
        tenantId: String(tenant._id),
        data: { refundMode: "CASH", refundUtr: "" },
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("reconciles checkout deductions + queued REFUND_PENDING payout to exactly ₹0 held in ledger", async () => {
    const { owner, bed1 } = await seedBase();
    await PgSettings.create({ key: "default", securityDepositEnabled: true });

    const { tenant } = await onboardTenant({
      actor: owner,
      data: baseOnboardPayload(bed1._id, "9123456783", {
        collectDeposit: true,
        securityDepositRupees: 9000,
        depositCollectedNow: true,
        depositPaymentMode: "UPI",
      }),
    });

    // Checkout with ₹1,500 damages and Pay Later
    await checkoutTenant({
      actor: owner,
      tenantId: String(tenant._id),
      data: {
        checkoutDate: "2027-01-25",
        advanceAdjustmentRupees: 0,
        damagesRupees: 1500,
        noticePenaltyRupees: 0,
        refundPaidNow: false,
      },
    });

    // Overview shows ₹7,500 refund pending & ₹0 held
    const beforePay = await getDepositsOverview({ actor: owner });
    expect(beforePay.summary.totalHeld).toBe(0);
    expect(beforePay.summary.totalRefundPending).toBe(750000);
    expect(beforePay.summary.totalRetained).toBe(150000);

    // Owner marks refund paid
    const paid = await refundTenantDeposit({
      actor: owner,
      tenantId: String(tenant._id),
      data: {
        refundMode: "UPI",
        refundUtr: "UTR9988776655",
        notes: "Paid via GPay",
      },
    });
    expect(paid.amountPaise).toBe(750000);
    expect(paid.tenant.depositStatus).toBe("REFUNDED");

    // Double payout must be rejected
    await expect(
      refundTenantDeposit({
        actor: owner,
        tenantId: String(tenant._id),
        data: { refundMode: "UPI", refundUtr: "UTR0000000000" },
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    // Reconciled overview & tenant statement both balance to ₹0 held
    const afterPay = await getDepositsOverview({ actor: owner });
    expect(afterPay.summary.totalHeld).toBe(0);
    expect(afterPay.summary.totalRefundPending).toBe(0);
    expect(afterPay.summary.totalRefunded).toBe(750000);
    expect(afterPay.summary.totalRetained).toBe(150000);

    const stmt = await buildTenantStatement(tenant._id);
    expect(stmt.summary.netDepositBalance).toBe(0);
    expect(stmt.summary.depositsCollected).toBe(900000);
    expect(stmt.summary.depositsRetained).toBe(150000);
    expect(stmt.summary.depositsRefunded).toBe(750000);
    expect(stmt.summary.depositStatus).toBe("REFUNDED");
  });
});
