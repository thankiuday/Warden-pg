import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter, requireRole } from "@/lib/rbac.js";
import { meterReadingSchema, monthKeySchema } from "@/lib/validators.js";
import { allocateElectricityToOccupants, calculateRoomElectricity } from "@/lib/electricity.js";
import { diffIstDaysInclusive, getMonthKey, istDateToUtcEnd, istDateToUtcStart } from "@/lib/ist.js";
import { recordAuditLog } from "@/lib/audit.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { Building, MeterReading, Room, RoomBed, TenantStay } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const billingMonthRaw = searchParams.get("billingMonth") || getMonthKey();
    const billingMonth = monthKeySchema.parse(billingMonthRaw);
    const buildingId = searchParams.get("buildingId") || null;

    const bScope = buildBuildingScopeFilter(actor, "buildingId", buildingId);
    const bScopeAgg = buildBuildingScopeFilter(actor, "buildingId", buildingId, {
      asObjectId: true,
    });
    const assignedIds =
      actor.role === "WARDEN" &&
      Array.isArray(actor.assignedBuildingIds) &&
      actor.assignedBuildingIds.length > 0
        ? actor.assignedBuildingIds
        : null;
    const buildingQuery = { status: { $ne: "ARCHIVED" } };
    if (assignedIds) buildingQuery._id = { $in: assignedIds };

    const [readings, roomBedsAgg, buildings] = await Promise.all([
      MeterReading.find({ billingMonth, ...bScope })
        .populate("recordedBy", "name role")
        .populate("approvedBy", "name role")
        .sort({ buildingName: 1, roomNumber: 1 })
        .lean(),
      RoomBed.aggregate([
        { $match: bScopeAgg },
        {
          $group: {
            _id: { roomId: "$roomId", roomNumber: "$roomNumber", buildingId: "$buildingId" },
            floor: { $first: "$floor" },
            roomType: { $first: "$roomType" },
            lastMeterReading: { $max: "$lastMeterReading" },
            occupiedCount: {
              $sum: { $cond: [{ $eq: ["$status", "OCCUPIED"] }, 1, 0] },
            },
          },
        },
        { $sort: { floor: 1, "_id.roomNumber": 1 } },
      ]),
      Building.find(buildingQuery)
        .select("name code")
        .sort({ isDefault: -1, name: 1 })
        .lean(),
    ]);

    const buildingMap = new Map(buildings.map((b) => [String(b._id), b]));
    const distinctBuildingIds = Array.from(
      new Set(roomBedsAgg.map((r) => (r._id.buildingId ? String(r._id.buildingId) : "GLOBAL")))
    );
    const settingsEntries = await Promise.all(
      distinctBuildingIds.map(async (bid) => {
        const eff = await getEffectiveSettingsForBuilding(bid === "GLOBAL" ? null : bid);
        return [
          bid,
          {
            ratePerUnitPaise:
              eff?.electricityRatePerUnitPaise === null ||
              eff?.electricityRatePerUnitPaise === undefined
                ? null
                : Number(eff.electricityRatePerUnitPaise),
            freeUnitsPerRoom: Number(eff?.electricityFreeUnitsPerRoom ?? 0),
          },
        ];
      })
    );
    const settingsByBuilding = new Map(settingsEntries);
    const defaultPolicy = settingsByBuilding.get("GLOBAL") ||
      settingsEntries[0]?.[1] || { ratePerUnitPaise: null, freeUnitsPerRoom: 0 };

    const rooms = roomBedsAgg.map((r) => {
      const bid = r._id.buildingId ? String(r._id.buildingId) : null;
      const b = bid ? buildingMap.get(bid) : null;
      const policy = settingsByBuilding.get(bid || "GLOBAL") || defaultPolicy;
      return {
        _id: r._id.roomId ? String(r._id.roomId) : r._id.roomNumber,
        roomId: r._id.roomId ? String(r._id.roomId) : null,
        roomNumber: r._id.roomNumber,
        buildingId: bid,
        buildingName: b?.name || "",
        buildingCode: b?.code || "",
        floor: r.floor,
        roomType: r.roomType || "NON_AC",
        lastMeterReading: r.lastMeterReading,
        occupiedCount: r.occupiedCount,
        ratePerUnitPaise: policy.ratePerUnitPaise,
        freeUnitsPerRoom: policy.freeUnitsPerRoom,
      };
    });

    return okResponse({
      readings,
      rooms,
      buildings: buildings.map((b) => ({ ...b, _id: String(b._id) })),
      billingMonth,
      ratePerUnitPaise: defaultPolicy.ratePerUnitPaise,
      freeUnitsPerRoom: defaultPolicy.freeUnitsPerRoom,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const body = await request.json();
    const parsed = meterReadingSchema.parse(body);
    const requestedRoomId = body.roomId || null;
    const requestedBuildingId = body.buildingId || null;

    let roomDoc = null;
    if (requestedRoomId) {
      if (!mongoose.isValidObjectId(requestedRoomId)) {
        throw new AppError("Invalid room ID.", 400, "INVALID_ID");
      }
      roomDoc = await Room.findById(requestedRoomId).lean();
    } else if (requestedBuildingId) {
      if (!mongoose.isValidObjectId(requestedBuildingId)) {
        throw new AppError("Invalid building ID.", 400, "INVALID_ID");
      }
      roomDoc = await Room.findOne({
        buildingId: requestedBuildingId,
        roomNumber: parsed.roomNumber,
      }).lean();
    }

    const dupFilter = roomDoc
      ? { roomId: roomDoc._id, billingMonth: parsed.billingMonth }
      : {
          ...(requestedBuildingId ? { buildingId: requestedBuildingId } : {}),
          roomNumber: parsed.roomNumber,
          billingMonth: parsed.billingMonth,
        };

    const existing = await MeterReading.findOne(dupFilter).lean();
    if (existing) {
      throw new AppError(
        `Meter reading for Room ${parsed.roomNumber} (${parsed.billingMonth}) already exists.`,
        409,
        "DUPLICATE_METER_READING"
      );
    }

    const bedQuery = roomDoc
      ? { roomId: roomDoc._id }
      : {
          ...(requestedBuildingId ? { buildingId: requestedBuildingId } : {}),
          roomNumber: parsed.roomNumber,
        };
    const roomBeds = await RoomBed.find(bedQuery).lean();
    if (!roomBeds.length) {
      throw new AppError(`Room ${parsed.roomNumber} does not exist.`, 404, "NOT_FOUND");
    }

    const effectiveBuildingId = roomDoc?.buildingId || roomBeds[0]?.buildingId || null;
    assertCanAccessBuilding(actor, effectiveBuildingId);
    const settings = await getEffectiveSettingsForBuilding(effectiveBuildingId);
    const buildingName = settings?.building?.name || "";
    const storedPrevReading = Math.max(...roomBeds.map((b) => Number(b.lastMeterReading || 0)));
    // Only OWNER may override previousReading; WARDEN always uses verified DB lastMeterReading
    const prevReading =
      actor.role === "OWNER" && parsed.previousReading !== undefined
        ? parsed.previousReading
        : storedPrevReading;

    const calc = calculateRoomElectricity({
      previousReading: prevReading,
      currentReading: parsed.currentReading,
      isMeterReset: parsed.isMeterReset,
      resetBaseReading: parsed.resetBaseReading,
      freeUnits: settings.electricityFreeUnitsPerRoom,
      ratePerUnitPaise: settings.electricityRatePerUnitPaise,
    });

    // Find stays overlapping this billingMonth for roommate allocation
    const [yr, mo] = parsed.billingMonth.split("-").map(Number);
    const mStart = istDateToUtcStart(yr, mo, 1);
    const endDays = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
    const mEnd = istDateToUtcEnd(yr, mo, endDays);

    const stayMatch = roomDoc
      ? { roomId: roomDoc._id }
      : { roomNumber: parsed.roomNumber };
    const overlappingStays = await TenantStay.find({
      ...stayMatch,
      checkInDate: { $lte: mEnd },
      $or: [{ checkOutDate: null }, { checkOutDate: { $gte: mStart } }],
    })
      .populate("tenantId", "name")
      .lean();

    const occupants = overlappingStays.map((st) => {
      const effStart = st.checkInDate > mStart ? st.checkInDate : mStart;
      const effEnd = st.checkOutDate && st.checkOutDate < mEnd ? st.checkOutDate : mEnd;
      const daysOccupied = Math.max(1, diffIstDaysInclusive(effStart, effEnd));
      return {
        tenantId: st.tenantId?._id || st.tenantId,
        tenantName: st.tenantId?.name || "Tenant",
        bedNumber: st.bedNumber,
        daysOccupied,
      };
    });

    const allocations = allocateElectricityToOccupants({
      totalBillPaise: calc.totalBillPaise,
      occupants,
      sharingPolicy: settings.electricitySharingPolicy,
    });

    const reading = await MeterReading.create({
      buildingId: effectiveBuildingId,
      buildingName,
      roomId: roomDoc?._id || null,
      roomNumber: parsed.roomNumber,
      billingMonth: parsed.billingMonth,
      ...calc,
      status: calc.isSuspicious ? "FLAGGED" : "RECORDED",
      allocations,
      recordedBy: actor._id,
      notes: parsed.notes || "",
    });

    await recordAuditLog({
      actor,
      action: calc.isSuspicious ? "METER_READING_FLAGGED" : "METER_READING_RECORDED",
      entityType: "MeterReading",
      entityId: reading._id,
      summary: `Recorded Room ${parsed.roomNumber} (${parsed.billingMonth}): ${calc.unitsConsumed} units${calc.isSuspicious ? ` [FLAGGED: ${calc.suspiciousReason}]` : ""}`,
      request,
    });

    return okResponse(
      { reading },
      calc.isSuspicious
        ? "Meter reading flagged as suspicious for Owner review."
        : "Meter reading recorded. Approve to bill tenants.",
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
