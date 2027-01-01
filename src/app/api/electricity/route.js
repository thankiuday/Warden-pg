import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter, requireRole } from "@/lib/rbac.js";
import { meterReadingSchema, monthKeySchema } from "@/lib/validators.js";
import {
  allocateElectricityToOccupants,
  calculateRoomElectricity,
  SPIKE_HIGH_UNITS_THRESHOLD,
} from "@/lib/electricity.js";
import { formatBillingPeriodLabel, getDefaultUtilityPeriod, getMonthKey } from "@/lib/ist.js";
import { formatINR, rupeesToPaise } from "@/lib/money.js";
import { recordAuditLog } from "@/lib/audit.js";
import { cleanupUploadedFile, saveUploadedFile } from "@/lib/upload.js";
import {
  notifyAcReadingTenants,
  syncRoomLastMeterReading,
} from "@/lib/services/acElectricityService.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { notifyRoles } from "@/lib/services/notificationService.js";
import { Building, MeterReading, Room, RoomBed } from "@/models/index.js";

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
        .select("+localPhotoPath")
        .populate("recordedBy", "name role")
        .populate("approvedBy", "name role")
        .sort({ buildingName: 1, roomNumber: 1 })
        .lean(),
      RoomBed.aggregate([
        // AC rooms only for tenant electricity billing
        { $match: { ...bScopeAgg, roomType: "AC" } },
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
        .select("name code utilityBillingCycle")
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
      const cycle = b?.utilityBillingCycle || "BI_MONTHLY";
      return {
        _id: r._id.roomId ? String(r._id.roomId) : r._id.roomNumber,
        roomId: r._id.roomId ? String(r._id.roomId) : null,
        roomNumber: r._id.roomNumber,
        buildingId: bid,
        buildingName: b?.name || "",
        buildingCode: b?.code || "",
        utilityBillingCycle: cycle,
        defaultPeriod: getDefaultUtilityPeriod(cycle),
        floor: r.floor,
        roomType: r.roomType || "AC",
        lastMeterReading: r.lastMeterReading,
        occupiedCount: r.occupiedCount,
        ratePerUnitPaise: policy.ratePerUnitPaise,
        freeUnitsPerRoom: policy.freeUnitsPerRoom,
      };
    });

    const mappedReadings = readings.map((r) => ({
      ...r,
      _id: String(r._id),
      hasPhoto: Boolean(r.localPhotoPath || r.cloudinaryUrl),
      photoUrl: r.localPhotoPath || r.cloudinaryUrl ? `/api/files/ac-meters/${r._id}` : "",
      localPhotoPath: undefined,
    }));

    return okResponse({
      readings: mappedReadings,
      rooms,
      buildings: buildings.map((b) => ({
        ...b,
        _id: String(b._id),
        utilityBillingCycle: b.utilityBillingCycle || "BI_MONTHLY",
        defaultPeriod: getDefaultUtilityPeriod(b.utilityBillingCycle || "BI_MONTHLY"),
      })),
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
    const contentType = request.headers.get("content-type") || "";
    let body;
    let photoFile = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      body = Object.fromEntries(fd.entries());
      const f = fd.get("meterPhoto");
      if (f && typeof f === "object" && f.size > 0) {
        photoFile = f;
      }
    } else {
      body = await request.json();
    }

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
        `AC meter reading for Room ${parsed.roomNumber} (${parsed.billingMonth}) already exists.`,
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
    const roomBeds = await RoomBed.find(bedQuery)
      .populate("currentTenantId", "name status isDeleted")
      .lean();
    if (!roomBeds.length) {
      throw new AppError(`Room ${parsed.roomNumber} does not exist.`, 404, "NOT_FOUND");
    }

    // Enforce AC-only rule for tenant electricity billing
    const roomType = roomDoc?.roomType || roomBeds[0]?.roomType || "NON_AC";
    if (roomType !== "AC") {
      throw new AppError(
        `Room ${parsed.roomNumber} is a Non-AC room. Electricity bills are only collected for AC rooms (log main bills under Building Bills).`,
        400,
        "NON_AC_ROOM"
      );
    }

    const effectiveBuildingId = roomDoc?.buildingId || roomBeds[0]?.buildingId || null;
    assertCanAccessBuilding(actor, effectiveBuildingId);
    const settings = await getEffectiveSettingsForBuilding(effectiveBuildingId);
    const buildingName = settings?.building?.name || "";

    // Both Owner and Warden may enter the per-unit rate directly on the form
    const effectiveRatePaise =
      parsed.ratePerUnitRupees !== undefined
        ? rupeesToPaise(parsed.ratePerUnitRupees)
        : Number(settings?.electricityRatePerUnitPaise ?? 900);

    const storedPrevReading = Math.max(...roomBeds.map((b) => Number(b.lastMeterReading || 0)));
    let calc;

    if (parsed.entryMode === "DIRECT_UNITS") {
      const units = Number(parsed.unitsConsumed ?? -1);
      if (!Number.isFinite(units) || units < 0) {
        throw new AppError("Enter valid non-negative units consumed.", 400, "INVALID_READING");
      }
      const isSuspicious = units > SPIKE_HIGH_UNITS_THRESHOLD;
      calc = {
        previousReading: storedPrevReading,
        currentReading: storedPrevReading,
        isMeterReset: false,
        resetBaseReading: 0,
        unitsConsumed: Number(units.toFixed(2)),
        freeUnitsApplied: 0,
        billableUnits: Number(units.toFixed(2)),
        ratePerUnitPaise: Math.round(effectiveRatePaise),
        totalBillPaise: Math.round(units * Math.round(effectiveRatePaise)),
        isSuspicious,
        suspiciousReason: isSuspicious
          ? `Unusually high consumption (${units} units, above ${SPIKE_HIGH_UNITS_THRESHOLD}-unit threshold). Please double-check meter digits.`
          : "",
      };
    } else {
      if (parsed.currentReading === undefined) {
        throw new AppError("Enter the current meter reading.", 400, "INVALID_READING");
      }
      // Only OWNER may override previousReading; WARDEN always uses verified DB lastMeterReading
      const prevReading =
        actor.role === "OWNER" && parsed.previousReading !== undefined
          ? parsed.previousReading
          : storedPrevReading;

      calc = calculateRoomElectricity({
        previousReading: prevReading,
        currentReading: parsed.currentReading,
        isMeterReset: parsed.isMeterReset,
        resetBaseReading: parsed.resetBaseReading,
        freeUnits: 0,
        ratePerUnitPaise: effectiveRatePaise,
      });
    }

    // ALWAYS equal split across currently living ACTIVE tenants in this AC room
    const occupants = roomBeds
      .filter(
        (b) =>
          b.status === "OCCUPIED" &&
          b.currentTenantId &&
          !b.currentTenantId.isDeleted &&
          b.currentTenantId.status === "ACTIVE"
      )
      .map((b) => ({
        tenantId: b.currentTenantId._id,
        tenantName: b.currentTenantId.name || "Tenant",
        bedNumber: b.bedNumber,
        daysOccupied: 30,
      }));

    const rawAllocations = allocateElectricityToOccupants({
      totalBillPaise: calc.totalBillPaise,
      occupants,
      sharingPolicy: "EQUAL_ROOMMATES",
    });

    const allocations = rawAllocations.map((a) => ({
      ...a,
      status: Number(a.amountPaise || 0) > 0 ? "UNPAID" : "PAID",
      paidAt: null,
      paidByTenantId: null,
      paidByTenantName: "",
      activeClaimId: null,
      receiptNumber: "",
    }));

    const periodStart = parsed.periodStart || parsed.billingMonth;
    const periodEnd = parsed.periodEnd && parsed.periodEnd >= periodStart ? parsed.periodEnd : periodStart;
    const periodLabel = formatBillingPeriodLabel(periodStart, periodEnd);

    // Decision: Owner ALWAYS approves before tenants are notified.
    // Only Owner can approve immediately upon saving (when reading is not suspicious).
    let initialStatus = "PENDING_APPROVAL";
    let approvedBy = null;
    let approvedAt = null;
    if (calc.isSuspicious) {
      initialStatus = "FLAGGED";
    } else if (actor.role === "OWNER" && parsed.approveImmediately) {
      initialStatus = "SENT";
      approvedBy = actor._id;
      approvedAt = new Date();
    }

    let savedFile = null;
    if (photoFile) {
      savedFile = await saveUploadedFile({
        file: photoFile,
        category: "ac-meter",
        monthKey: parsed.billingMonth,
        allowPdf: false,
      });
    }

    try {
      const reading = await MeterReading.create({
        buildingId: effectiveBuildingId,
        buildingName,
        roomId: roomDoc?._id || null,
        roomNumber: parsed.roomNumber,
        kind: "AC_ROOM",
        entryMode: parsed.entryMode,
        billingMonth: parsed.billingMonth,
        periodStart,
        periodEnd,
        periodLabel,
        previousReading: calc.previousReading,
        currentReading: calc.currentReading,
        isMeterReset: calc.isMeterReset,
        resetBaseReading: calc.resetBaseReading,
        unitsConsumed: calc.unitsConsumed,
        freeUnitsApplied: calc.freeUnitsApplied,
        billableUnits: calc.billableUnits,
        ratePerUnitPaise: calc.ratePerUnitPaise,
        totalBillPaise: calc.totalBillPaise,
        localPhotoPath: savedFile?.relativePath || "",
        cloudinaryUrl: savedFile?.cloudinaryUrl || "",
        cloudinaryPublicId: savedFile?.cloudinaryPublicId || "",
        mimeType: savedFile?.mimeType || "",
        fileSize: savedFile?.fileSize || 0,
        isSuspicious: calc.isSuspicious,
        suspiciousReason: calc.suspiciousReason,
        status: initialStatus,
        allocations,
        recordedBy: actor._id,
        approvedBy,
        approvedAt,
        notes: parsed.notes || "",
      });

      if (initialStatus === "SENT") {
        await syncRoomLastMeterReading(reading);
        await notifyAcReadingTenants(reading);
      } else {
        await notifyRoles({
          roles: ["OWNER"],
          title: calc.isSuspicious ? "Flagged AC Reading Needs Review" : "AC Reading Pending Approval",
          message: `${actor.name} recorded AC Room ${parsed.roomNumber} (${periodLabel}): ${calc.unitsConsumed} units (${formatINR(calc.totalBillPaise)}). Review and approve to notify ${allocations.length} tenant(s).`,
          category: "PAYMENT",
          relatedEntityType: "MeterReading",
          relatedEntityId: reading._id,
          actionUrl: "/owner/electricity",
        });
      }

      await recordAuditLog({
        actor,
        action:
          initialStatus === "SENT"
            ? "AC_METER_SENT"
            : calc.isSuspicious
              ? "METER_READING_FLAGGED"
              : "METER_READING_RECORDED",
        entityType: "MeterReading",
        entityId: reading._id,
        summary: `AC Room ${parsed.roomNumber} (${periodLabel}): ${calc.unitsConsumed} units, ${formatINR(calc.totalBillPaise)} [${initialStatus}]`,
        request,
      });

      return okResponse(
        {
          reading: {
            ...reading.toObject(),
            _id: String(reading._id),
            hasPhoto: Boolean(savedFile),
            photoUrl: savedFile ? `/api/files/ac-meters/${reading._id}` : "",
            localPhotoPath: undefined,
          },
        },
        initialStatus === "SENT"
          ? `AC bill sent and ${allocations.length} roommate(s) notified.`
          : calc.isSuspicious
            ? "AC reading flagged as suspicious for Owner review."
            : "AC reading saved. Waiting for Owner approval before notifying tenants.",
        201
      );
    } catch (err) {
      if (savedFile) await cleanupUploadedFile(savedFile);
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
