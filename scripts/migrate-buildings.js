/**
 * Idempotent migration script: converts legacy single-building RoomBed / MeterReading data
 * into the Building -> Room -> RoomBed hierarchy and swaps old global unique indexes.
 *
 * Usage: npm run migrate:buildings
 */
import mongoose from "mongoose";
import { connectDB } from "../src/lib/db.js";
import {
  Building,
  MeterReading,
  PaymentClaim,
  PgSettings,
  Room,
  RoomBed,
  Subscription,
  TenantStay,
  Ticket,
  User,
} from "../src/models/index.js";

async function dropLegacyIndexIfPresent(collection, indexName) {
  try {
    const indexes = await collection.indexes();
    if (indexes.some((ix) => ix.name === indexName)) {
      await collection.dropIndex(indexName);
      console.log(`[MIGRATE] Dropped legacy index ${collection.collectionName}.${indexName}`);
    }
  } catch (err) {
    console.warn(`[MIGRATE] Skip dropping ${indexName}:`, err?.message);
  }
}

async function run() {
  await connectDB();
  console.log("[MIGRATE] Connected to MongoDB.");

  const settings = await PgSettings.findOne({ singletonKey: "DEFAULT" }).lean();
  let defaultBuilding = await Building.findOne({ isDefault: true });

  if (!defaultBuilding) {
    defaultBuilding = await Building.findOne({ status: { $ne: "ARCHIVED" } }).sort({ createdAt: 1 });
  }

  if (!defaultBuilding) {
    const legacyBedsCount = await RoomBed.countDocuments({});
    if (legacyBedsCount === 0) {
      console.log("[MIGRATE] No existing beds found. Nothing to migrate.");
      await mongoose.disconnect();
      return;
    }

    defaultBuilding = await Building.create({
      name: settings?.pgName || "Main PG Building",
      code: "PG1",
      address: settings?.address || "",
      city: settings?.city || "",
      totalFloors: 1,
      genderPolicy: "CO_LIVING",
      status: "ACTIVE",
      isDefault: true,
    });
    console.log(`[MIGRATE] Created default building "${defaultBuilding.name}" (${defaultBuilding.code}).`);
  }

  // Drop old global unique indexes that conflict with multi-building
  await dropLegacyIndexIfPresent(RoomBed.collection, "roomNumber_1_bedNumber_1");
  await dropLegacyIndexIfPresent(MeterReading.collection, "roomNumber_1_billingMonth_1");

  // Migrate RoomBed docs without roomId/buildingId
  const legacyBeds = await RoomBed.find({
    $or: [{ buildingId: null }, { roomId: null }],
  }).lean();

  let maxFloor = defaultBuilding.totalFloors - 1;
  let roomsCreated = 0;
  let bedsUpdated = 0;

  const grouped = new Map();
  for (const b of legacyBeds) {
    const key = String(b.roomNumber);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(b);
  }

  for (const [roomNumber, group] of grouped.entries()) {
    const first = group[0];
    const floor = Number(first.floor || 0);
    if (floor > maxFloor) maxFloor = floor;

    let room = await Room.findOne({ buildingId: defaultBuilding._id, roomNumber });
    if (!room) {
      room = await Room.create({
        buildingId: defaultBuilding._id,
        floor,
        roomNumber,
        sharingType: first.sharingType || "DOUBLE",
        roomType: first.roomType || "NON_AC",
        baseRent: Number(first.baseRent || 0),
        lastMeterReading: Math.max(...group.map((b) => Number(b.lastMeterReading || 0))),
        status: group.every((b) => b.status === "MAINTENANCE") ? "MAINTENANCE" : "ACTIVE",
      });
      roomsCreated += 1;
    }

    const res = await RoomBed.updateMany(
      { _id: { $in: group.map((b) => b._id) } },
      { $set: { buildingId: defaultBuilding._id, roomId: room._id } }
    );
    bedsUpdated += res.modifiedCount || 0;
  }

  if (maxFloor + 1 > defaultBuilding.totalFloors) {
    defaultBuilding.totalFloors = maxFloor + 1;
    await defaultBuilding.save();
  }

  // Backfill MeterReadings
  const legacyReadings = await MeterReading.find({
    $or: [{ buildingId: null }, { roomId: null }],
  }).lean();
  for (const mr of legacyReadings) {
    const room = await Room.findOne({
      buildingId: defaultBuilding._id,
      roomNumber: mr.roomNumber,
    }).lean();
    if (room) {
      await MeterReading.updateOne(
        { _id: mr._id },
        {
          $set: {
            buildingId: defaultBuilding._id,
            buildingName: defaultBuilding.name,
            roomId: room._id,
          },
        }
      );
    }
  }

  // Backfill snapshots on User, TenantStay, Subscription, PaymentClaim, Ticket
  await Promise.all([
    User.updateMany(
      { role: "TENANT", currentBuildingId: null, currentBedId: { $ne: null } },
      { $set: { currentBuildingId: defaultBuilding._id, buildingName: defaultBuilding.name } }
    ),
    TenantStay.updateMany(
      { buildingId: null },
      { $set: { buildingId: defaultBuilding._id, buildingName: defaultBuilding.name } }
    ),
    Subscription.updateMany(
      { buildingId: null },
      { $set: { buildingId: defaultBuilding._id, buildingName: defaultBuilding.name } }
    ),
    PaymentClaim.updateMany(
      { buildingId: null },
      { $set: { buildingId: defaultBuilding._id, buildingName: defaultBuilding.name } }
    ),
    Ticket.updateMany(
      { buildingId: null },
      { $set: { buildingId: defaultBuilding._id, buildingName: defaultBuilding.name } }
    ),
  ]);

  // Sync new partial unique indexes
  await Promise.all([
    Building.syncIndexes(),
    Room.syncIndexes(),
    RoomBed.syncIndexes(),
    MeterReading.syncIndexes(),
  ]);

  console.log(
    `[MIGRATE] Complete! roomsCreated=${roomsCreated}, bedsUpdated=${bedsUpdated}, readingsUpdated=${legacyReadings.length}`
  );
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("[MIGRATE_FATAL]", err);
  process.exit(1);
});
