import mongoose from "mongoose";
import { AppError } from "../apiResponse.js";
import { recordAuditLog } from "../audit.js";
import { connectDB } from "../db.js";
import { rupeesToPaise } from "../money.js";
import { getOrCreatePgSettings } from "./settingsService.js";
import {
  Building,
  Room,
  RoomBed,
  User,
} from "../../models/index.js";

const SHARING_BED_COUNTS = {
  SINGLE: 1,
  DOUBLE: 2,
  TRIPLE: 3,
  QUAD: 4,
  DORM: 6,
};

export function defaultBedCountForSharing(sharingType, customCount) {
  if (sharingType === "DORM") {
    return Math.min(16, Math.max(2, Number(customCount || SHARING_BED_COUNTS.DORM)));
  }
  return SHARING_BED_COUNTS[sharingType] || 2;
}

export function generateBedLabels(count) {
  const labels = [];
  for (let i = 0; i < count; i += 1) {
    if (i < 26) labels.push(String.fromCharCode(65 + i)); // A..Z
    else labels.push(`B${i + 1}`);
  }
  return labels;
}

export function formatFloorLabel(floor) {
  const f = Number(floor || 0);
  if (f === 0) return "Ground Floor";
  const mod100 = f % 100;
  const mod10 = f % 10;
  let suffix = "th";
  if (mod100 < 11 || mod100 > 13) {
    if (mod10 === 1) suffix = "st";
    else if (mod10 === 2) suffix = "nd";
    else if (mod10 === 3) suffix = "rd";
  }
  return `${f}${suffix} Floor`;
}

/**
 * Resolve effective building settings by overlaying non-empty building overrides
 * onto global PgSettings defaults.
 */
export async function getEffectiveSettingsForBuilding(buildingId = null) {
  const globalSettings = await getOrCreatePgSettings();
  if (!buildingId || !mongoose.isValidObjectId(buildingId)) {
    return { ...globalSettings, building: null };
  }

  const building = await Building.findById(buildingId).lean();
  if (!building) {
    return { ...globalSettings, building: null };
  }

  return {
    ...globalSettings,
    pgName: building.name || globalSettings.pgName,
    address: building.address || globalSettings.address,
    city: building.city || globalSettings.city,
    wifiSsid: building.wifiSsid || globalSettings.wifiSsid,
    wifiPassword: building.wifiPassword || globalSettings.wifiPassword,
    houseRules:
      Array.isArray(building.houseRules) && building.houseRules.length > 0
        ? building.houseRules
        : globalSettings.houseRules,
    electricityRatePerUnitPaise:
      building.electricityRatePerUnitPaise !== null &&
      building.electricityRatePerUnitPaise !== undefined
        ? Number(building.electricityRatePerUnitPaise)
        : Number(globalSettings.electricityRatePerUnitPaise),
    electricityFreeUnitsPerRoom:
      building.electricityFreeUnitsPerRoom !== null &&
      building.electricityFreeUnitsPerRoom !== undefined
        ? Number(building.electricityFreeUnitsPerRoom)
        : Number(globalSettings.electricityFreeUnitsPerRoom),
    electricitySharingPolicy:
      building.electricitySharingPolicy || globalSettings.electricitySharingPolicy,
    building: {
      _id: String(building._id),
      name: building.name,
      code: building.code,
      landmark: building.landmark || "",
      genderPolicy: building.genderPolicy || "CO_LIVING",
      totalFloors: building.totalFloors || 1,
    },
  };
}

/**
 * List buildings with single-pass aggregated KPIs (no N+1 queries).
 */
export async function listBuildingsWithStats({ buildingIds = null, includeArchived = false } = {}) {
  await connectDB();

  const match = {};
  if (!includeArchived) match.status = { $ne: "ARCHIVED" };
  if (Array.isArray(buildingIds) && buildingIds.length > 0) {
    match._id = { $in: buildingIds.map((id) => new mongoose.Types.ObjectId(String(id))) };
  }

  const buildings = await Building.find(match).sort({ isDefault: -1, name: 1 }).lean();
  if (!buildings.length) return [];

  const bIds = buildings.map((b) => b._id);

  const [roomStats, bedStats] = await Promise.all([
    Room.aggregate([
      { $match: { buildingId: { $in: bIds } } },
      {
        $group: {
          _id: "$buildingId",
          totalRooms: { $sum: 1 },
          acRooms: { $sum: { $cond: [{ $eq: ["$roomType", "AC"] }, 1, 0] } },
          nonAcRooms: { $sum: { $cond: [{ $eq: ["$roomType", "NON_AC"] }, 1, 0] } },
          maintenanceRooms: { $sum: { $cond: [{ $eq: ["$status", "MAINTENANCE"] }, 1, 0] } },
          floors: { $addToSet: "$floor" },
        },
      },
    ]),
    RoomBed.aggregate([
      { $match: { buildingId: { $in: bIds } } },
      {
        $group: {
          _id: "$buildingId",
          totalBeds: { $sum: 1 },
          occupiedBeds: { $sum: { $cond: [{ $eq: ["$status", "OCCUPIED"] }, 1, 0] } },
          vacantBeds: { $sum: { $cond: [{ $eq: ["$status", "VACANT"] }, 1, 0] } },
          reservedBeds: { $sum: { $cond: [{ $eq: ["$status", "RESERVED"] }, 1, 0] } },
          maintenanceBeds: { $sum: { $cond: [{ $eq: ["$status", "MAINTENANCE"] }, 1, 0] } },
          potentialMonthlyRentPaise: { $sum: "$baseRent" },
        },
      },
    ]),
  ]);

  const roomMap = new Map(roomStats.map((r) => [String(r._id), r]));
  const bedMap = new Map(bedStats.map((b) => [String(b._id), b]));

  return buildings.map((b) => {
    const key = String(b._id);
    const rs = roomMap.get(key) || {};
    const bs = bedMap.get(key) || {};
    return {
      ...b,
      _id: key,
      stats: {
        totalFloorsConfigured: b.totalFloors || 1,
        activeFloorsCount: Array.isArray(rs.floors) ? rs.floors.length : 0,
        totalRooms: rs.totalRooms || 0,
        acRooms: rs.acRooms || 0,
        nonAcRooms: rs.nonAcRooms || 0,
        maintenanceRooms: rs.maintenanceRooms || 0,
        totalBeds: bs.totalBeds || 0,
        occupiedBeds: bs.occupiedBeds || 0,
        vacantBeds: bs.vacantBeds || 0,
        reservedBeds: bs.reservedBeds || 0,
        maintenanceBeds: bs.maintenanceBeds || 0,
        potentialMonthlyRentPaise: bs.potentialMonthlyRentPaise || 0,
      },
    };
  });
}

/**
 * Fetch a building with all its rooms and beds grouped floor-wise in O(n) (3 DB queries total).
 */
export async function getBuildingDetailTree(buildingId, actorRole = "OWNER") {
  if (!buildingId || !mongoose.isValidObjectId(buildingId)) {
    throw new AppError("Invalid building ID.", 400, "INVALID_ID");
  }
  await connectDB();

  const [building, rooms, beds] = await Promise.all([
    Building.findById(buildingId).lean(),
    Room.find({ buildingId }).sort({ floor: 1, roomNumber: 1 }).lean(),
    RoomBed.find({ buildingId })
      .populate("currentTenantId", "name phone status monthlyRent joiningDate profilePhotoUrl")
      .sort({ floor: 1, roomNumber: 1, bedNumber: 1 })
      .lean(),
  ]);

  if (!building) {
    throw new AppError("Building not found.", 404, "NOT_FOUND");
  }

  const bedsByRoom = new Map();
  for (const b of beds) {
    const key = String(b.roomId);
    if (!bedsByRoom.has(key)) bedsByRoom.set(key, []);
    bedsByRoom.get(key).push({
      ...b,
      _id: String(b._id),
      buildingId: b.buildingId ? String(b.buildingId) : String(building._id),
      roomId: b.roomId ? String(b.roomId) : null,
      buildingName: building.name,
      buildingCode: building.code,
      currentTenant: b.currentTenantId
        ? {
            _id: String(b.currentTenantId._id),
            name: b.currentTenantId.name,
            phone: actorRole === "OWNER" ? b.currentTenantId.phone : undefined,
            status: b.currentTenantId.status,
            monthlyRent: b.currentTenantId.monthlyRent,
            joiningDate: b.currentTenantId.joiningDate,
            profilePhotoUrl: b.currentTenantId.profilePhotoUrl || "",
          }
        : null,
      currentTenantId: b.currentTenantId ? String(b.currentTenantId._id) : null,
    });
  }

  const floorMap = new Map();
  // Ensure configured floors appear even if empty (0..totalFloors-1)
  const totalFloors = Math.max(1, Number(building.totalFloors || 1));
  for (let f = 0; f < totalFloors; f += 1) {
    floorMap.set(f, {
      floor: f,
      label: formatFloorLabel(f),
      rooms: [],
      stats: { totalRooms: 0, acRooms: 0, nonAcRooms: 0, totalBeds: 0, occupiedBeds: 0, vacantBeds: 0, reservedBeds: 0 },
    });
  }

  for (const r of rooms) {
    const f = Number(r.floor || 0);
    if (!floorMap.has(f)) {
      floorMap.set(f, {
        floor: f,
        label: formatFloorLabel(f),
        rooms: [],
        stats: { totalRooms: 0, acRooms: 0, nonAcRooms: 0, totalBeds: 0, occupiedBeds: 0, vacantBeds: 0, reservedBeds: 0 },
      });
    }
    const rBeds = bedsByRoom.get(String(r._id)) || [];
    const enrichedRoom = {
      ...r,
      _id: String(r._id),
      buildingId: String(r.buildingId),
      buildingName: building.name,
      buildingCode: building.code,
      beds: rBeds,
      bedStats: {
        total: rBeds.length,
        occupied: rBeds.filter((b) => b.status === "OCCUPIED").length,
        vacant: rBeds.filter((b) => b.status === "VACANT").length,
        reserved: rBeds.filter((b) => b.status === "RESERVED").length,
        maintenance: rBeds.filter((b) => b.status === "MAINTENANCE").length,
      },
    };

    const fg = floorMap.get(f);
    fg.rooms.push(enrichedRoom);
    fg.stats.totalRooms += 1;
    if (r.roomType === "AC") fg.stats.acRooms += 1;
    else fg.stats.nonAcRooms += 1;
    fg.stats.totalBeds += enrichedRoom.bedStats.total;
    fg.stats.occupiedBeds += enrichedRoom.bedStats.occupied;
    fg.stats.vacantBeds += enrichedRoom.bedStats.vacant;
    fg.stats.reservedBeds += enrichedRoom.bedStats.reserved;
  }

  const floors = Array.from(floorMap.values()).sort((a, b) => a.floor - b.floor);

  const stats = {
    totalRooms: rooms.length,
    acRooms: rooms.filter((r) => r.roomType === "AC").length,
    nonAcRooms: rooms.filter((r) => r.roomType === "NON_AC").length,
    totalBeds: beds.length,
    occupiedBeds: beds.filter((b) => b.status === "OCCUPIED").length,
    vacantBeds: beds.filter((b) => b.status === "VACANT").length,
    reservedBeds: beds.filter((b) => b.status === "RESERVED").length,
    maintenanceBeds: beds.filter((b) => b.status === "MAINTENANCE").length,
    potentialMonthlyRentPaise: beds.reduce((s, b) => s + Number(b.baseRent || 0), 0),
  };

  return {
    building: { ...building, _id: String(building._id) },
    floors,
    stats,
  };
}

/**
 * Create a single room and automatically generate its beds inside a building.
 */
export async function createRoomWithBeds({ actor, buildingId, data, request = null }) {
  if (!mongoose.isValidObjectId(buildingId)) {
    throw new AppError("Invalid building ID.", 400, "INVALID_ID");
  }
  await connectDB();

  const building = await Building.findById(buildingId);
  if (!building || building.status === "ARCHIVED") {
    throw new AppError("Active building not found.", 404, "NOT_FOUND");
  }

  const existing = await Room.findOne({
    buildingId: building._id,
    roomNumber: data.roomNumber,
  }).lean();
  if (existing) {
    throw new AppError(
      `Room ${data.roomNumber} already exists in ${building.name}.`,
      409,
      "DUPLICATE_ROOM"
    );
  }

  const baseRentPaise = rupeesToPaise(data.baseRentRupees);
  const bedCount = defaultBedCountForSharing(data.sharingType, data.bedCount);
  const bedLabels = generateBedLabels(bedCount);

  const room = await Room.create({
    buildingId: building._id,
    floor: data.floor,
    roomNumber: data.roomNumber,
    sharingType: data.sharingType,
    roomType: data.roomType,
    baseRent: baseRentPaise,
    attachedBathroom: data.attachedBathroom !== false,
    hasBalcony: Boolean(data.hasBalcony),
    notes: data.notes || "",
    status: "ACTIVE",
  });

  const bedDocs = bedLabels.map((label) => ({
    buildingId: building._id,
    roomId: room._id,
    floor: room.floor,
    roomNumber: room.roomNumber,
    bedNumber: label,
    sharingType: room.sharingType,
    roomType: room.roomType,
    baseRent: baseRentPaise,
    hasRentOverride: false,
    status: "VACANT",
  }));
  const beds = await RoomBed.insertMany(bedDocs);

  // Auto-expand building.totalFloors if user added a room on a higher floor
  if (data.floor + 1 > building.totalFloors) {
    building.totalFloors = data.floor + 1;
    await building.save();
  }

  await recordAuditLog({
    actor,
    action: "ROOM_CREATED",
    entityType: "Room",
    entityId: room._id,
    summary: `Created ${building.name} Room ${room.roomNumber} (${room.roomType}, ${room.sharingType}, ${beds.length} beds)`,
    request,
  });

  return { room, beds };
}

/**
 * Bulk-generate rooms and beds on a floor in one fast operation.
 * Safely skips existing room numbers and reports what was created vs skipped.
 */
export async function bulkCreateRooms({ actor, buildingId, data, request = null }) {
  if (!mongoose.isValidObjectId(buildingId)) {
    throw new AppError("Invalid building ID.", 400, "INVALID_ID");
  }
  await connectDB();

  const building = await Building.findById(buildingId);
  if (!building || building.status === "ARCHIVED") {
    throw new AppError("Active building not found.", 404, "NOT_FOUND");
  }

  const candidateNumbers = [];
  for (let i = 0; i < data.count; i += 1) {
    const rawNum = String(data.startNumber + i);
    const padded = data.padLength > 0 ? rawNum.padStart(data.padLength, "0") : rawNum;
    candidateNumbers.push(`${data.prefix || ""}${padded}`);
  }

  const existingRooms = await Room.find({
    buildingId: building._id,
    roomNumber: { $in: candidateNumbers },
  })
    .select("roomNumber")
    .lean();
  const existingSet = new Set(existingRooms.map((r) => r.roomNumber));

  const toCreate = candidateNumbers.filter((rn) => !existingSet.has(rn));
  const skippedRoomNumbers = candidateNumbers.filter((rn) => existingSet.has(rn));

  if (!toCreate.length) {
    throw new AppError(
      "All specified room numbers already exist in this building.",
      409,
      "ALL_ROOMS_EXIST"
    );
  }

  const baseRentPaise = rupeesToPaise(data.baseRentRupees);
  const bedCount = defaultBedCountForSharing(data.sharingType, data.dormBedCount);
  const bedLabels = generateBedLabels(bedCount);

  const createdRooms = await Room.insertMany(
    toCreate.map((roomNumber) => ({
      buildingId: building._id,
      floor: data.floor,
      roomNumber,
      sharingType: data.sharingType,
      roomType: data.roomType,
      baseRent: baseRentPaise,
      attachedBathroom: data.attachedBathroom !== false,
      hasBalcony: Boolean(data.hasBalcony),
      status: "ACTIVE",
    }))
  );

  const bedPayloads = [];
  for (const r of createdRooms) {
    for (const label of bedLabels) {
      bedPayloads.push({
        buildingId: building._id,
        roomId: r._id,
        floor: r.floor,
        roomNumber: r.roomNumber,
        bedNumber: label,
        sharingType: r.sharingType,
        roomType: r.roomType,
        baseRent: baseRentPaise,
        hasRentOverride: false,
        status: "VACANT",
      });
    }
  }
  const createdBeds = await RoomBed.insertMany(bedPayloads);

  if (data.floor + 1 > building.totalFloors) {
    building.totalFloors = data.floor + 1;
    await building.save();
  }

  await recordAuditLog({
    actor,
    action: "ROOMS_BULK_CREATED",
    entityType: "Building",
    entityId: building._id,
    summary: `Bulk-created ${createdRooms.length} rooms (${createdBeds.length} beds) on ${formatFloorLabel(data.floor)} of ${building.name}`,
    metadata: {
      floor: data.floor,
      roomType: data.roomType,
      sharingType: data.sharingType,
      createdCount: createdRooms.length,
      bedsCreated: createdBeds.length,
      skippedRoomNumbers,
    },
    request,
  });

  return {
    createdRoomsCount: createdRooms.length,
    createdBedsCount: createdBeds.length,
    createdRoomNumbers: toCreate,
    skippedRoomNumbers,
  };
}

/**
 * Update a Room entity and cleanly propagate roomType, sharingType, roomNumber,
 * and non-overridden baseRent to its child RoomBed documents.
 */
export async function updateRoomEntity({ actor, roomId, data, request = null }) {
  if (!mongoose.isValidObjectId(roomId)) {
    throw new AppError("Invalid room ID.", 400, "INVALID_ID");
  }
  await connectDB();

  const room = await Room.findById(roomId);
  if (!room) throw new AppError("Room not found.", 404, "NOT_FOUND");

  const beds = await RoomBed.find({ roomId: room._id }).lean();
  const hasOccupied = beds.some((b) => b.status === "OCCUPIED" || b.currentTenantId);
  const hasReserved = beds.some((b) => b.status === "RESERVED");

  if (data.status && ["MAINTENANCE", "INACTIVE"].includes(data.status) && (hasOccupied || hasReserved)) {
    throw new AppError(
      "Cannot mark this room as Maintenance or Inactive while beds are occupied or reserved.",
      409,
      "ROOM_OCCUPIED"
    );
  }

  if (data.roomNumber && data.roomNumber !== room.roomNumber) {
    const dup = await Room.findOne({
      buildingId: room.buildingId,
      roomNumber: data.roomNumber,
      _id: { $ne: room._id },
    }).lean();
    if (dup) {
      throw new AppError(
        `Room ${data.roomNumber} already exists in this building.`,
        409,
        "DUPLICATE_ROOM"
      );
    }
  }

  const oldRoomNumber = room.roomNumber;
  if (actor.role === "OWNER") {
    if (data.roomNumber) room.roomNumber = data.roomNumber;
    if (data.floor !== undefined) room.floor = data.floor;
    if (data.sharingType) room.sharingType = data.sharingType;
    if (data.roomType) room.roomType = data.roomType;
    if (data.baseRentRupees !== undefined) room.baseRent = rupeesToPaise(data.baseRentRupees);
    if (data.attachedBathroom !== undefined) room.attachedBathroom = data.attachedBathroom;
    if (data.hasBalcony !== undefined) room.hasBalcony = data.hasBalcony;
    if (data.notes !== undefined) room.notes = data.notes;
  }
  if (data.status) room.status = data.status;

  await room.save();

  // Propagate synced fields to child beds
  const bedSet = {
    floor: room.floor,
    roomNumber: room.roomNumber,
    sharingType: room.sharingType,
    roomType: room.roomType,
  };
  await RoomBed.updateMany({ roomId: room._id }, { $set: bedSet });

  // Propagate suggested room rent only to vacant beds without a custom override
  // (never silently changes occupied/negotiated tenant rents)
  if (actor.role === "OWNER" && data.baseRentRupees !== undefined) {
    await RoomBed.updateMany(
      { roomId: room._id, status: "VACANT", hasRentOverride: { $ne: true } },
      { $set: { baseRent: room.baseRent } }
    );

    if (data.applyRentToCurrentTenants) {
      await User.updateMany(
        { currentRoomId: room._id, role: "TENANT", status: "ACTIVE" },
        { $set: { monthlyRent: room.baseRent } }
      );
    }
  }

  if (oldRoomNumber !== room.roomNumber) {
    await User.updateMany(
      { currentRoomId: room._id },
      { $set: { roomNumber: room.roomNumber } }
    );
  }

  if (data.status === "MAINTENANCE" || data.status === "ACTIVE") {
    await RoomBed.updateMany(
      {
        roomId: room._id,
        status: { $in: ["VACANT", "MAINTENANCE"] },
        currentTenantId: null,
      },
      { $set: { status: data.status === "MAINTENANCE" ? "MAINTENANCE" : "VACANT" } }
    );
  }

  await recordAuditLog({
    actor,
    action: "ROOM_UPDATED",
    entityType: "Room",
    entityId: room._id,
    summary: `Updated Room ${room.roomNumber} (${room.roomType}, ${room.sharingType}, ${room.status})`,
    request,
  });

  return room;
}
