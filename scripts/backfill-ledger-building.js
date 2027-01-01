/**
 * One-time metadata backfill: populate missing `buildingId` on legacy LedgerEntry rows
 * from their linked Subscription or Tenant User record.
 *
 * Safe by default (dry-run). Pass `--apply` to persist changes:
 *   node --env-file=.env scripts/backfill-ledger-building.js
 *   node --env-file=.env scripts/backfill-ledger-building.js --apply
 */
import mongoose from "mongoose";
import { connectDB } from "../src/lib/db.js";
import { Subscription, User } from "../src/models/index.js";

const APPLY = process.argv.includes("--apply");

async function main() {
  await connectDB();
  const col = mongoose.connection.db.collection("ledger_entries");
  const missing = await col
    .find({ $or: [{ buildingId: null }, { buildingId: { $exists: false } }] })
    .project({ _id: 1, txRef: 1, type: 1, tenantId: 1, subscriptionId: 1 })
    .toArray();

  console.log(`[BACKFILL] Found ${missing.length} ledger entries missing buildingId. Mode: ${APPLY ? "APPLY" : "DRY-RUN"}`);

  let updated = 0;
  let skipped = 0;
  for (const entry of missing) {
    let bId = null;
    if (entry.subscriptionId) {
      const sub = await Subscription.findById(entry.subscriptionId).select("buildingId").lean();
      bId = sub?.buildingId || null;
    }
    if (!bId && entry.tenantId) {
      const u = await User.findById(entry.tenantId).select("currentBuildingId").lean();
      bId = u?.currentBuildingId || null;
    }
    if (!bId) {
      skipped += 1;
      continue;
    }
    if (APPLY) {
      await col.updateOne({ _id: entry._id }, { $set: { buildingId: bId } });
    }
    updated += 1;
  }

  console.log(`[BACKFILL] ${APPLY ? "Updated" : "Would update"}: ${updated} | Unresolvable (skipped): ${skipped}`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("[BACKFILL_ERROR]", err?.message || err);
  process.exit(1);
});
