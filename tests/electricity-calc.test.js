import { describe, expect, it } from "vitest";
import { calculateRoomElectricity, SPIKE_HIGH_UNITS_THRESHOLD } from "@/lib/electricityCalc.js";

describe("Shared Electricity Calculation (electricityCalc.js)", () => {
  it("handles first reading (previousReading === 0)", () => {
    const res = calculateRoomElectricity({
      previousReading: 0,
      currentReading: 120,
      freeUnits: 20,
      ratePerUnitPaise: 900,
    });
    expect(res.isFirstReading).toBe(true);
    expect(res.unitsConsumed).toBe(120);
    expect(res.freeUnitsApplied).toBe(20);
    expect(res.billableUnits).toBe(100);
    expect(res.totalBillPaise).toBe(90000);
    expect(res.isSuspicious).toBe(false);
    expect(res.rateMissing).toBe(false);
  });

  it("handles zero units consumed (current === previous)", () => {
    const res = calculateRoomElectricity({
      previousReading: 500,
      currentReading: 500,
      freeUnits: 50,
      ratePerUnitPaise: 900,
    });
    expect(res.unitsConsumed).toBe(0);
    expect(res.freeUnitsApplied).toBe(0);
    expect(res.billableUnits).toBe(0);
    expect(res.totalBillPaise).toBe(0);
    expect(res.isSuspicious).toBe(false);
  });

  it("flags current < previous without meter reset and never produces negative bill", () => {
    const res = calculateRoomElectricity({
      previousReading: 600,
      currentReading: 550,
      isMeterReset: false,
      ratePerUnitPaise: 900,
    });
    expect(res.unitsConsumed).toBe(0);
    expect(res.totalBillPaise).toBe(0);
    expect(res.isSuspicious).toBe(true);
    expect(res.suspiciousReason).toMatch(/lower than previous/i);
  });

  it("flags high consumption strictly above SPIKE_HIGH_UNITS_THRESHOLD (2500)", () => {
    const atLimit = calculateRoomElectricity({
      previousReading: 1000,
      currentReading: 1000 + SPIKE_HIGH_UNITS_THRESHOLD,
      ratePerUnitPaise: 900,
    });
    expect(atLimit.isSuspicious).toBe(false);

    const overLimit = calculateRoomElectricity({
      previousReading: 1000,
      currentReading: 1000 + SPIKE_HIGH_UNITS_THRESHOLD + 1,
      ratePerUnitPaise: 900,
    });
    expect(overLimit.isSuspicious).toBe(true);
    expect(overLimit.suspiciousReason).toMatch(/high consumption/i);
  });

  it("handles missing rate cleanly without NaN or bogus ₹0 bill", () => {
    const res = calculateRoomElectricity({
      previousReading: 100,
      currentReading: 200,
      freeUnits: 0,
      ratePerUnitPaise: null,
    });
    expect(res.rateMissing).toBe(true);
    expect(res.ratePerUnitPaise).toBeNull();
    expect(res.totalBillPaise).toBeNull();
    expect(res.unitsConsumed).toBe(100);
  });

  it("handles meter reset valid and suspicious cases", () => {
    const ok = calculateRoomElectricity({
      previousReading: 9900,
      currentReading: 40,
      isMeterReset: true,
      resetBaseReading: 10000,
      freeUnits: 20,
      ratePerUnitPaise: 800,
    });
    expect(ok.isSuspicious).toBe(false);
    expect(ok.unitsConsumed).toBe(140);
    expect(ok.billableUnits).toBe(120);
    expect(ok.totalBillPaise).toBe(96000);

    const bad = calculateRoomElectricity({
      previousReading: 9900,
      currentReading: 40,
      isMeterReset: true,
      resetBaseReading: 9800,
      ratePerUnitPaise: 800,
    });
    expect(bad.isSuspicious).toBe(true);
    expect(bad.unitsConsumed).toBe(40);
  });

  it("throws INVALID_READING for negative readings", () => {
    expect(() =>
      calculateRoomElectricity({ previousReading: 100, currentReading: -5 })
    ).toThrow(/non-negative/i);
  });
});
