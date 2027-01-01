import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret } from "@/lib/auth.js";
import { onboardTenant, shiftTenantRoom } from "@/lib/services/tenantLifecycleService.js";
import { updateRoomEntity } from "@/lib/services/buildingService.js";
import {
  Building,
  LedgerEntry,
  PaymentClaim,
  Room,
  RoomBed,
  Subscription,
  User,
} from "@/models/index.js";

describe("Onboarding Payment Status, Negotiable Rent & Screenshot-Only Claims", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("handles PAID, PARTIAL, and UNPAID initial rent on onboarding and logs immutable ledger", async () => {
    const owner = await User.create({
      name: "Owner",
      phone: "9876530001",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    const bld = await Building.create({ name: "Oak PG", code: "OAK", totalFloors: 2 });
    const room = await Room.create({
      buildingId: bld._id,
      floor: 1,
      roomNumber: "101",
      sharingType: "TRIPLE",
      roomType: "NON_AC",
      baseRent: 900000,
    });
    const [bedA, bedB, bedC] = await RoomBed.create([
      { buildingId: bld._id, roomId: room._id, floor: 1, roomNumber: "101", bedNumber: "A", baseRent: 900000 },
      { buildingId: bld._id, roomId: room._id, floor: 1, roomNumber: "101", bedNumber: "B", baseRent: 900000 },
      { buildingId: bld._id, roomId: room._id, floor: 1, roomNumber: "101", bedNumber: "C", baseRent: 900000 },
    ]);

    const common = {
      pin: "1234",
      guardianName: "Parent",
      guardianPhone: "9876599999",
      permanentAddress: "12 MG Road, Bengaluru",
      joiningDate: "2026-12-01",
      securityDepositRupees: 0,
      billingCycleType: "ROLLING_ANNIVERSARY",
    };

    // 1. PAID full negotiated rent (₹7,500 instead of suggested ₹9,000)
    const rPaid = await onboardTenant({
      actor: owner,
      data: {
        ...common,
        bedId: String(bedA._id),
        name: "Tenant Paid",
        phone: "9876530011",
        monthlyRentRupees: 7500,
        initialPaymentStatus: "PAID",
        initialPaymentMode: "UPI",
        initialPaymentReceivedBy: "OWNER",
      },
    });
    expect(rPaid.subscription.status).toBe("CLOSED");
    expect(rPaid.subscription.paidAmount).toBe(750000);
    const paidLedger = await LedgerEntry.findOne({
      tenantId: rPaid.tenant._id,
      type: "RENT_COLLECTION",
    }).lean();
    expect(paidLedger).toBeTruthy();
    expect(paidLedger.amount).toBe(750000);
    expect(paidLedger.accountBucket).toBe("OWNER_UPI");

    // 2. PARTIAL payment (₹4,000 cash to Warden out of ₹8,000)
    const rPartial = await onboardTenant({
      actor: owner,
      data: {
        ...common,
        bedId: String(bedB._id),
        name: "Tenant Partial",
        phone: "9876530012",
        monthlyRentRupees: 8000,
        initialPaymentStatus: "PARTIAL",
        initialPaymentAmountRupees: 4000,
        initialPaymentMode: "CASH",
        initialPaymentReceivedBy: "WARDEN",
      },
    });
    expect(rPartial.subscription.paidAmount).toBe(400000);
    expect(rPartial.subscription.status).not.toBe("CLOSED");
    const partialLedger = await LedgerEntry.findOne({
      tenantId: rPartial.tenant._id,
      type: "RENT_COLLECTION",
    }).lean();
    expect(partialLedger.accountBucket).toBe("WARDEN_CASH");

    // 3. UNPAID (tenant portal shows full ₹8,500 due)
    const rUnpaid = await onboardTenant({
      actor: owner,
      data: {
        ...common,
        bedId: String(bedC._id),
        name: "Tenant Unpaid",
        phone: "9876530013",
        monthlyRentRupees: 8500,
        initialPaymentStatus: "UNPAID",
      },
    });
    expect(rUnpaid.subscription.paidAmount).toBe(0);
    expect(rUnpaid.subscription.totalAmount).toBe(850000);

    // Editing room suggested rent does NOT overwrite occupied bed/tenant negotiated rents
    await updateRoomEntity({
      actor: owner,
      roomId: String(room._id),
      data: { baseRentRupees: 11000, applyRentToCurrentTenants: false },
    });
    expect((await RoomBed.findById(bedA._id).lean()).baseRent).toBe(900000);
    expect((await User.findById(rPaid.tenant._id).lean()).monthlyRent).toBe(750000);

    // Shifting room preserves tenant's negotiated rent unless explicitly changed
    const bedD = await RoomBed.create({
      buildingId: bld._id,
      roomId: room._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "D",
      baseRent: 1200000,
      status: "VACANT",
    });
    await shiftTenantRoom({
      actor: owner,
      tenantId: rPaid.tenant._id,
      targetBedId: bedD._id,
      effectiveDate: "2026-12-10",
    });
    expect((await User.findById(rPaid.tenant._id).lean()).monthlyRent).toBe(750000);
  });

  it("allows multiple PENDING screenshot-only payment claims with empty UTR without duplicate key collision", async () => {
    const t1 = await User.create({
      name: "T1",
      phone: "9876530021",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
    });
    const t2 = await User.create({
      name: "T2",
      phone: "9876530022",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
    });
    const sub1 = await Subscription.create({
      tenantId: t1._id,
      roomNumber: "101",
      bedNumber: "A",
      billingMonth: "2026-12",
      cycleStart: new Date("2026-12-01"),
      cycleEnd: new Date("2026-12-31"),
      dueDate: new Date("2026-12-06"),
      baseRent: 800000,
      totalAmount: 800000,
      status: "ACTIVE",
    });
    const sub2 = await Subscription.create({
      tenantId: t2._id,
      roomNumber: "101",
      bedNumber: "B",
      billingMonth: "2026-12",
      cycleStart: new Date("2026-12-01"),
      cycleEnd: new Date("2026-12-31"),
      dueDate: new Date("2026-12-06"),
      baseRent: 800000,
      totalAmount: 800000,
      status: "ACTIVE",
    });

    const c1 = await PaymentClaim.create({
      subscriptionId: sub1._id,
      tenantId: t1._id,
      tenantName: "T1",
      roomNumber: "101",
      bedNumber: "A",
      billingMonth: "2026-12",
      amountPaid: 800000,
      paidTo: "OWNER",
      utrNumber: "",
      status: "PENDING",
    });
    const c2 = await PaymentClaim.create({
      subscriptionId: sub2._id,
      tenantId: t2._id,
      tenantName: "T2",
      roomNumber: "101",
      bedNumber: "B",
      billingMonth: "2026-12",
      amountPaid: 800000,
      paidTo: "OWNER",
      utrNumber: "",
      status: "PENDING",
    });
    expect(c1._id).toBeTruthy();
    expect(c2._id).toBeTruthy();
  });
});

