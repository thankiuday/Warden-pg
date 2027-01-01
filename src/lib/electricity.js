import { AppError } from "./apiResponse.js";
import {
  calculateRoomElectricity as calculateRoomElectricityPure,
  SPIKE_HIGH_UNITS_THRESHOLD,
} from "./electricityCalc.js";

export { SPIKE_HIGH_UNITS_THRESHOLD };

/**
 * Pure calculation for monthly room electricity consumption and roommate sharing.
 * Wraps the shared pure calculator so server routes emit AppError on bad input.
 */
export function calculateRoomElectricity(args) {
  try {
    return calculateRoomElectricityPure({
      ...args,
      ratePerUnitPaise: args?.ratePerUnitPaise === undefined ? 900 : args.ratePerUnitPaise,
    });
  } catch (err) {
    if (err?.errorCode === "INVALID_READING") {
      throw new AppError(err.message, 400, "INVALID_READING");
    }
    throw err;
  }
}

/**
 * Split totalBillPaise across room occupants using EQUAL_ROOMMATES or PRORATA_DAYS.
 * Uses deterministic largest-remainder distribution so the sum of roommate shares
 * equals `totalBillPaise` to the exact paisa.
 */
export function allocateElectricityToOccupants({
  totalBillPaise,
  occupants, // [{ tenantId, tenantName, bedNumber, daysOccupied }]
  sharingPolicy = "EQUAL_ROOMMATES",
}) {
  if (!occupants || occupants.length === 0) return [];
  if (totalBillPaise <= 0) {
    return occupants.map((o) => ({
      ...o,
      shareRatio: Number((1 / occupants.length).toFixed(4)),
      amountPaise: 0,
    }));
  }

  const weights = occupants.map((o) =>
    sharingPolicy === "PRORATA_DAYS" ? Math.max(1, Number(o.daysOccupied || 1)) : 1
  );
  const totalWeight = weights.reduce((s, w) => s + w, 0);

  const exactShares = weights.map((w) => (totalBillPaise * w) / totalWeight);
  const floored = exactShares.map((val) => Math.floor(val));
  let remainder = totalBillPaise - floored.reduce((s, v) => s + v, 0);

  // Distribute remainder paise deterministically by largest fractional part
  const order = exactShares
    .map((val, idx) => ({ idx, frac: val - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    floored[order[i].idx] += 1;
    remainder -= 1;
  }

  return occupants.map((o, idx) => ({
    tenantId: o.tenantId,
    tenantName: o.tenantName,
    bedNumber: o.bedNumber,
    daysOccupied: o.daysOccupied || 30,
    shareRatio: Number((weights[idx] / totalWeight).toFixed(4)),
    amountPaise: floored[idx],
  }));
}
