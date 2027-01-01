import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import {
  hashSecret,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
} from "@/lib/auth.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { shiftTenantRoom } from "@/lib/services/tenantLifecycleService.js";
import { POST as createBuildingRoute, GET as listBuildingsRoute } from "@/app/api/buildings/route.js";
import { GET as getBuildingRoute, DELETE as deleteBuildingRoute } from "@/app/api/buildings/[id]/route.js";
import { POST as bulkRoomsRoute } from "@/app/api/buildings/[id]/rooms/bulk/route.js";
import { PATCH as updateRoomRoute, DELETE as deleteRoomRoute } from "@/app/api/rooms/entity/[roomId]/route.js";
import { GET as listRoomsRoute } from "@/app/api/rooms/route.js";
import { POST as recordMeterRoute } from "@/app/api/electricity/route.js";
import {
  Building,
  MeterReading,
  PgSettings,
  Room,
  RoomBed,
  Session,
  User,
} from "@/models/index.js";

async function makeCookie(user) {
  const jti = `mb-jti-${user._id}-${Math.random().toString(36).slice(2, 8)}`;
  await Session.create({
    jti,
    userId: user._id,
    role: user.role,
    expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
  });
  const token = await signSessionToken({
    userId: user._id,
    role: user.role,
    jti,
    tokenVersion: user.tokenVersion || 1,
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe("Multi-Building Hierarchy (Building -> Floor -> Room -> Bed)", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("creates multiple buildings with identical room numbers and bulk-generates beds cleanly", async () => {
    const owner = await User.create({
      name: "Owner",
      phone: "9876510001",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    const cookie = await makeCookie(owner);

    const b1Res = await createBuildingRoute(
      new NextRequest("http://localhost:3000/api/buildings", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          name: "Sunrise Residency",
          code: "SR",
          totalFloors: 2,
          genderPolicy: "BOYS",
        }),
      })
    );
    expect(b1Res.status).toBe(201);
    const b1 = (await b1Res.json()).data.building;

    // Duplicate building code blocked
    const dupCodeRes = await createBuildingRoute(
      new NextRequest("http://localhost:3000/api/buildings", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ name: "Other PG", code: "SR" }),
      })
    );
    expect(dupCodeRes.status).toBe(409);

    const b2Res = await createBuildingRoute(
      new NextRequest("http://localhost:3000/api/buildings", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          name: "Greenwood PG",
          code: "GW",
          totalFloors: 3,
          genderPolicy: "GIRLS",
          wifiSsid: "Greenwood-5G",
          electricityRateRupees: 11,
        }),
      })
    );
    expect(b2Res.status).toBe(201);
    const b2 = (await b2Res.json()).data.building;

    // Bulk create Room 101..103 (DOUBLE AC) in BOTH buildings
    const bulk1 = await bulkRoomsRoute(
      new NextRequest(`http://localhost:3000/api/buildings/${b1._id}/rooms/bulk`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          floor: 1,
          startNumber: 101,
          count: 3,
          sharingType: "DOUBLE",
          roomType: "AC",
          baseRentRupees: 9500,
        }),
      }),
      { params: Promise.resolve({ id: b1._id }) }
    );
    expect(bulk1.status).toBe(201);
    const bulk1Data = (await bulk1.json()).data;
    expect(bulk1Data.createdRoomsCount).toBe(3);
    expect(bulk1Data.createdBedsCount).toBe(6);

    const bulk2 = await bulkRoomsRoute(
      new NextRequest(`http://localhost:3000/api/buildings/${b2._id}/rooms/bulk`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          floor: 1,
          startNumber: 101,
          count: 2,
          sharingType: "TRIPLE",
          roomType: "NON_AC",
          baseRentRupees: 7500,
        }),
      }),
      { params: Promise.resolve({ id: b2._id }) }
    );
    expect(bulk2.status).toBe(201);
    const bulk2Data = (await bulk2.json()).data;
    expect(bulk2Data.createdRoomsCount).toBe(2);
    expect(bulk2Data.createdBedsCount).toBe(6);

    // Re-running bulk on b1 skips existing 101..103 and creates 104
    const bulkAgain = await bulkRoomsRoute(
      new NextRequest(`http://localhost:3000/api/buildings/${b1._id}/rooms/bulk`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          floor: 1,
          startNumber: 101,
          count: 4,
          sharingType: "DOUBLE",
          roomType: "AC",
          baseRentRupees: 9500,
        }),
      }),
      { params: Promise.resolve({ id: b1._id }) }
    );
    expect(bulkAgain.status).toBe(201);
    const bulkAgainData = (await bulkAgain.json()).data;
    expect(bulkAgainData.createdRoomNumbers).toEqual(["104"]);
    expect(bulkAgainData.skippedRoomNumbers).toEqual(["101", "102", "103"]);

    // List buildings returns live stats
    const listRes = await listBuildingsRoute(
      new NextRequest("http://localhost:3000/api/buildings", { headers: { cookie } })
    );
    const listData = (await listRes.json()).data.buildings;
    const sr = listData.find((x) => x.code === "SR");
    const gw = listData.find((x) => x.code === "GW");
    expect(sr.stats.totalRooms).toBe(4);
    expect(sr.stats.acRooms).toBe(4);
    expect(gw.stats.totalRooms).toBe(2);
    expect(gw.stats.nonAcRooms).toBe(2);

    // Global settings + optional per-building override
    await PgSettings.create({
      singletonKey: "DEFAULT",
      pgName: "Main PG",
      wifiSsid: "Main-WiFi",
      electricityRatePerUnitPaise: 900,
    });
    const eff1 = await getEffectiveSettingsForBuilding(b1._id);
    const eff2 = await getEffectiveSettingsForBuilding(b2._id);
    expect(eff1.wifiSsid).toBe("Main-WiFi");
    expect(eff1.electricityRatePerUnitPaise).toBe(900);
    expect(eff2.wifiSsid).toBe("Greenwood-5G");
    expect(eff2.electricityRatePerUnitPaise).toBe(1100);
  });

  it("propagates AC/rent updates respecting bed overrides, guards occupied deletes, and supports cross-building shifts", async () => {
    const owner = await User.create({
      name: "Owner",
      phone: "9876510011",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    const cookie = await makeCookie(owner);

    const b1 = await Building.create({ name: "Block A", code: "BA", totalFloors: 2 });
    const b2 = await Building.create({ name: "Block B", code: "BB", totalFloors: 2 });

    const r1 = await Room.create({
      buildingId: b1._id,
      floor: 1,
      roomNumber: "101",
      sharingType: "DOUBLE",
      roomType: "NON_AC",
      baseRent: 800000,
    });
    const r2 = await Room.create({
      buildingId: b2._id,
      floor: 1,
      roomNumber: "101",
      sharingType: "SINGLE",
      roomType: "AC",
      baseRent: 1200000,
    });

    const bedA = await RoomBed.create({
      buildingId: b1._id,
      roomId: r1._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "A",
      sharingType: "DOUBLE",
      roomType: "NON_AC",
      baseRent: 800000,
      hasRentOverride: false,
      status: "VACANT",
    });
    const bedB = await RoomBed.create({
      buildingId: b1._id,
      roomId: r1._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "B",
      sharingType: "DOUBLE",
      roomType: "NON_AC",
      baseRent: 900000,
      hasRentOverride: true,
      status: "VACANT",
    });
    const destBed = await RoomBed.create({
      buildingId: b2._id,
      roomId: r2._id,
      floor: 1,
      roomNumber: "101",
      bedNumber: "A",
      sharingType: "SINGLE",
      roomType: "AC",
      baseRent: 1200000,
      status: "VACANT",
    });

    // Update room to AC and ₹8,500 — bedA updates, bedB keeps custom ₹9,000
    const patchRes = await updateRoomRoute(
      new NextRequest(`http://localhost:3000/api/rooms/entity/${r1._id}`, {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ roomType: "AC", baseRentRupees: 8500 }),
      }),
      { params: Promise.resolve({ roomId: String(r1._id) }) }
    );
    expect(patchRes.status).toBe(200);
    expect((await RoomBed.findById(bedA._id).lean()).roomType).toBe("AC");
    expect((await RoomBed.findById(bedA._id).lean()).baseRent).toBe(850000);
    expect((await RoomBed.findById(bedB._id).lean()).roomType).toBe("AC");
    expect((await RoomBed.findById(bedB._id).lean()).baseRent).toBe(900000);

    // Place tenant in bedA -> cannot delete room or building while occupied
    const tenant = await User.create({
      name: "Karan",
      phone: "9876510012",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
      currentBuildingId: b1._id,
      buildingName: b1.name,
      currentRoomId: r1._id,
      currentBedId: bedA._id,
      roomNumber: "101",
      bedNumber: "A",
      monthlyRent: 850000,
    });
    bedA.status = "OCCUPIED";
    bedA.currentTenantId = tenant._id;
    await bedA.save();

    const delRoomFail = await deleteRoomRoute(
      new NextRequest(`http://localhost:3000/api/rooms/entity/${r1._id}`, {
        method: "DELETE",
        headers: { cookie },
      }),
      { params: Promise.resolve({ roomId: String(r1._id) }) }
    );
    expect(delRoomFail.status).toBe(409);

    const delBldFail = await deleteBuildingRoute(
      new NextRequest(`http://localhost:3000/api/buildings/${b1._id}`, {
        method: "DELETE",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: String(b1._id) }) }
    );
    expect(delBldFail.status).toBe(409);

    // Cross-building shift: Block A 101-A -> Block B 101-A
    await shiftTenantRoom({
      actor: owner,
      tenantId: tenant._id,
      targetBedId: destBed._id,
      effectiveDate: "2026-12-15",
      reason: "Moved to single AC room in Block B",
    });

    const movedTenant = await User.findById(tenant._id).lean();
    expect(String(movedTenant.currentBuildingId)).toBe(String(b2._id));
    expect(movedTenant.buildingName).toBe("Block B");
    // Negotiated rent is preserved on shift unless explicitly changed
    expect(movedTenant.monthlyRent).toBe(850000);

    // Now Block A is empty and can be deleted cleanly
    const delBldOk = await deleteBuildingRoute(
      new NextRequest(`http://localhost:3000/api/buildings/${b1._id}`, {
        method: "DELETE",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: String(b1._id) }) }
    );
    expect(delBldOk.status).toBe(200);
  });

  it("enforces Warden building scoping and supports same roomNumber meter readings across buildings", async () => {
    const owner = await User.create({
      name: "Owner",
      phone: "9876510021",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    const b1 = await Building.create({ name: "North Wing", code: "NW", totalFloors: 2 });
    const b2 = await Building.create({
      name: "South Wing",
      code: "SW",
      totalFloors: 2,
      electricityRatePerUnitPaise: 1200,
    });
    const r1 = await Room.create({
      buildingId: b1._id,
      floor: 1,
      roomNumber: "101",
      sharingType: "DOUBLE",
      roomType: "AC",
      baseRent: 900000,
    });
    const r2 = await Room.create({
      buildingId: b2._id,
      floor: 1,
      roomNumber: "101",
      sharingType: "DOUBLE",
      roomType: "NON_AC",
      baseRent: 750000,
    });
    await RoomBed.create([
      {
        buildingId: b1._id,
        roomId: r1._id,
        floor: 1,
        roomNumber: "101",
        bedNumber: "A",
        baseRent: 900000,
      },
      {
        buildingId: b2._id,
        roomId: r2._id,
        floor: 1,
        roomNumber: "101",
        bedNumber: "A",
        baseRent: 750000,
      },
    ]);

    const scopedWarden = await User.create({
      name: "North Warden",
      phone: "9876510022",
      pinHash: hashSecret("1234"),
      role: "WARDEN",
      status: "ACTIVE",
      assignedBuildingIds: [b1._id],
    });
    const globalWarden = await User.create({
      name: "Global Warden",
      phone: "9876510023",
      pinHash: hashSecret("1234"),
      role: "WARDEN",
      status: "ACTIVE",
      assignedBuildingIds: [],
    });

    const ownerCookie = await makeCookie(owner);
    const scopedCookie = await makeCookie(scopedWarden);
    const globalCookie = await makeCookie(globalWarden);

    // Scoped warden only sees North Wing beds & gets 403 on South Wing
    const scopedRooms = await listRoomsRoute(
      new NextRequest("http://localhost:3000/api/rooms", { headers: { cookie: scopedCookie } })
    );
    const srJson = await scopedRooms.json();
    expect(srJson.data.beds).toHaveLength(1);
    expect(srJson.data.beds[0].buildingCode).toBe("NW");

    const forbiddenB2 = await getBuildingRoute(
      new NextRequest(`http://localhost:3000/api/buildings/${b2._id}`, {
        headers: { cookie: scopedCookie },
      }),
      { params: Promise.resolve({ id: String(b2._id) }) }
    );
    expect(forbiddenB2.status).toBe(403);

    // Unassigned warden sees all buildings (backward-compatible)
    const globalRooms = await listRoomsRoute(
      new NextRequest("http://localhost:3000/api/rooms", { headers: { cookie: globalCookie } })
    );
    expect((await globalRooms.json()).data.beds).toHaveLength(2);

    // Both buildings can record meter readings for Room 101 in the SAME month!
    const mr1 = await recordMeterRoute(
      new NextRequest("http://localhost:3000/api/electricity", {
        method: "POST",
        headers: { cookie: ownerCookie, "content-type": "application/json" },
        body: JSON.stringify({
          roomId: String(r1._id),
          buildingId: String(b1._id),
          roomNumber: "101",
          billingMonth: "2026-12",
          previousReading: 100,
          currentReading: 150,
        }),
      })
    );
    expect(mr1.status).toBe(201);

    const mr2 = await recordMeterRoute(
      new NextRequest("http://localhost:3000/api/electricity", {
        method: "POST",
        headers: { cookie: ownerCookie, "content-type": "application/json" },
        body: JSON.stringify({
          roomId: String(r2._id),
          buildingId: String(b2._id),
          roomNumber: "101",
          billingMonth: "2026-12",
          previousReading: 200,
          currentReading: 250,
        }),
      })
    );
    expect(mr2.status).toBe(201);
    expect(await MeterReading.countDocuments({ billingMonth: "2026-12" })).toBe(2);
    const mr2Doc = (await mr2.json()).data.reading;
    expect(mr2Doc.ratePerUnitPaise).toBe(1200);
    expect(mr2Doc.totalBillPaise).toBe(50 * 1200);
  });
});
