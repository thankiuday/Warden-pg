import { describe, it, expect } from "vitest";
import {
  calculateInitialBillingCycle,
  calculateNextBillingCycle,
  calculateRoomShiftRentDifference,
  evaluateSubscriptionStatus,
} from "@/lib/billing.js";
import { allocateElectricityToOccupants, calculateRoomElectricity } from "@/lib/electricity.js";
import { calculateCheckoutSettlement } from "@/lib/services/tenantLifecycleService.js";
import { istDateToUtcStart } from "@/lib/ist.js";

describe("Billing, Pro-Rata, Electricity & Checkout Calculations", () => {
  it("calculates full and pro-rata FIXED_FIRST initial billing accurately in integer paise", () => {
    // Joining on 1st Dec 2026 -> full ₹9,000 (900000 paise)
    const full = calculateInitialBillingCycle({
      joiningDate: "2026-12-01",
      monthlyRentPaise: 900000,
      billingCycleType: "FIXED_FIRST",
      fixedBillingDay: 1,
    });
    expect(full.isProRata).toBe(false);
    expect(full.baseRent).toBe(900000);
    expect(full.totalCycleDays).toBe(31);

    // Joining on 17th Dec 2026 (15 days out of 31 days: 17..31 inclusive)
    const proRata = calculateInitialBillingCycle({
      joiningDate: "2026-12-17",
      monthlyRentPaise: 930000, // ₹9,300 -> ₹300/day -> 15 * 300 = ₹4,500
      billingCycleType: "FIXED_FIRST",
      fixedBillingDay: 1,
    });
    expect(proRata.isProRata).toBe(true);
    expect(proRata.proRataDays).toBe(15);
    expect(proRata.totalCycleDays).toBe(31);
    expect(proRata.baseRent).toBe(450000);
  });

  it("handles ROLLING_ANNIVERSARY and month clamping cleanly", () => {
    const initial = calculateInitialBillingCycle({
      joiningDate: "2027-01-31",
      monthlyRentPaise: 1000000,
      billingCycleType: "ROLLING_ANNIVERSARY",
    });
    expect(initial.isProRata).toBe(false);
    expect(initial.baseRent).toBe(1000000);

    const next = calculateNextBillingCycle({
      previousCycleEnd: initial.cycleEnd,
      monthlyRentPaise: 1000000,
      billingCycleType: "ROLLING_ANNIVERSARY",
      anniversaryDay: 31,
    });
    expect(next.billingMonth).toBe("2027-02");
  });

  it("evaluates EXPIRING_SOON, OVERDUE, and CLOSED subscription transitions", () => {
    const sub = {
      baseRent: 800000,
      electricityShare: 50000,
      previousArrears: 0,
      adjustments: 0,
      paidAmount: 0,
      dueDate: istDateToUtcStart(2026, 12, 10),
      cycleEnd: istDateToUtcStart(2026, 12, 31),
    };

    const overdue = evaluateSubscriptionStatus(sub, istDateToUtcStart(2026, 12, 12), 3);
    expect(overdue.status).toBe("OVERDUE");
    expect(overdue.outstanding).toBe(850000);

    const partial = evaluateSubscriptionStatus(
      { ...sub, paidAmount: 500000 },
      istDateToUtcStart(2026, 12, 5),
      3
    );
    expect(partial.status).toBe("ACTIVE");
    expect(partial.outstanding).toBe(350000);

    const paid = evaluateSubscriptionStatus(
      { ...sub, paidAmount: 850000 },
      istDateToUtcStart(2026, 12, 15),
      3
    );
    expect(paid.status).toBe("CLOSED");
    expect(paid.outstanding).toBe(0);

    // Expiring soon when dueDate is end of cycle and we are within 3 days
    const expSub = {
      ...sub,
      dueDate: istDateToUtcStart(2026, 12, 31),
    };
    const expiring = evaluateSubscriptionStatus(expSub, istDateToUtcStart(2026, 12, 29), 3);
    expect(expiring.status).toBe("EXPIRING_SOON");
  });

  it("calculates mid-cycle room shift rent difference accurately", () => {
    const diff = calculateRoomShiftRentDifference({
      oldMonthlyRentPaise: 600000,
      newMonthlyRentPaise: 900000,
      effectiveDate: "2026-12-17", // 15 remaining days in 31-day month
      cycleEnd: istDateToUtcStart(2026, 12, 31),
      totalCycleDays: 31,
    });
    expect(diff).toBe(Math.round((300000 * 15) / 31));
  });

  it("computes electricity bills, flags negative readings, and splits exact paisa among roommates", () => {
    const valid = calculateRoomElectricity({
      previousReading: 1200,
      currentReading: 1350,
      freeUnits: 50,
      ratePerUnitPaise: 900,
    });
    expect(valid.isSuspicious).toBe(false);
    expect(valid.unitsConsumed).toBe(150);
    expect(valid.billableUnits).toBe(100);
    expect(valid.totalBillPaise).toBe(90000);

    const suspicious = calculateRoomElectricity({
      previousReading: 1350,
      currentReading: 1200,
      isMeterReset: false,
    });
    expect(suspicious.isSuspicious).toBe(true);

    // Odd total split across 3 equal roommates -> exact sum guaranteed
    const shares = allocateElectricityToOccupants({
      totalBillPaise: 10000, // ₹100 / 3 = 3334 + 3333 + 3333
      occupants: [
        { tenantId: "1", tenantName: "A", bedNumber: "A", daysOccupied: 30 },
        { tenantId: "2", tenantName: "B", bedNumber: "B", daysOccupied: 30 },
        { tenantId: "3", tenantName: "C", bedNumber: "C", daysOccupied: 30 },
      ],
      sharingPolicy: "EQUAL_ROOMMATES",
    });
    const sum = shares.reduce((s, x) => s + x.amountPaise, 0);
    expect(sum).toBe(10000);
  });

  it("computes itemized checkout settlement refund correctly", () => {
    const settlement = calculateCheckoutSettlement({
      securityDepositPaise: 1000000,
      advanceAdjustmentPaise: 200000,
      outstandingRentPaise: 300000,
      electricityDuesPaise: 45000,
      damagesPaise: 50000,
      noticePenaltyPaise: 100000,
    });
    expect(settlement.netRefund).toBe(705000);
  });
});
