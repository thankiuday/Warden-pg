import { describe, expect, it } from "vitest";
import {
  calculateCheckoutSettlement,
  splitOpenSubscriptionDues,
} from "@/lib/checkoutCalc.js";

describe("Shared Checkout Settlement Calculation (checkoutCalc.js)", () => {
  it("splits open subscription dues between electricity and rent, skipping CLOSED subs", () => {
    const dues = splitOpenSubscriptionDues([
      { status: "ACTIVE", totalAmount: 900000, paidAmount: 500000, electricityShare: 150000 }, // out 4000 -> elec 1500, rent 2500
      { status: "OVERDUE", totalAmount: 200000, paidAmount: 150000, electricityShare: 80000 }, // out 500 -> elec 500, rent 0
      { status: "CLOSED", totalAmount: 800000, paidAmount: 0, electricityShare: 100000 }, // ignored
    ]);
    expect(dues.electricityDuesPaise).toBe(200000);
    expect(dues.outstandingRentPaise).toBe(250000);
  });

  it("computes positive, exact zero, and negative (receivable) net refunds identically", () => {
    const pos = calculateCheckoutSettlement({
      securityDepositPaise: 1000000,
      advanceAdjustmentPaise: 200000,
      outstandingRentPaise: 300000,
      electricityDuesPaise: 50000,
      damagesPaise: 100000,
      noticePenaltyPaise: 50000,
    });
    expect(pos.netRefund).toBe(700000);

    const zero = calculateCheckoutSettlement({
      securityDepositPaise: 500000,
      outstandingRentPaise: 500000,
    });
    expect(zero.netRefund).toBe(0);

    const neg = calculateCheckoutSettlement({
      securityDepositPaise: 500000,
      outstandingRentPaise: 600000,
      electricityDuesPaise: 100000,
      damagesPaise: 50000,
    });
    expect(neg.netRefund).toBe(-250000);
  });
});
