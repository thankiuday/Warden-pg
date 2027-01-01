import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import {
  hashSecret,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
} from "@/lib/auth.js";
import {
  ACCOUNT_DELETE_GRACE_MS,
  purgeExpiredDeletedAccounts,
} from "@/lib/services/accountDeletionService.js";
import { DELETE as softDeleteRoute } from "@/app/api/accounts/[id]/route.js";
import { GET as listDeletedRoute } from "@/app/api/accounts/deleted/route.js";
import { POST as restoreRoute } from "@/app/api/accounts/[id]/restore/route.js";
import { DELETE as permanentDeleteRoute } from "@/app/api/accounts/[id]/permanent/route.js";
import { GET as listTenantsRoute } from "@/app/api/tenants/route.js";
import { GET as listWardensRoute } from "@/app/api/users/warden/route.js";
import { POST as loginRoute } from "@/app/api/auth/login/route.js";
import {
  AuditLog,
  LedgerEntry,
  Notification,
  RoomBed,
  Session,
  User,
} from "@/models/index.js";

async function createAuthedCookie(user) {
  const jti = `jti-${user._id}-${Math.random().toString(36).slice(2, 8)}`;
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

describe("Account Soft-Delete, 48h Recovery & Auto-Purge", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("blocks WARDEN/TENANT from deleting accounts and prevents deleting OWNER or self", async () => {
    const owner = await User.create({
      name: "Owner",
      phone: "9876500001",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    const warden = await User.create({
      name: "Warden",
      phone: "9876500002",
      pinHash: hashSecret("1234"),
      role: "WARDEN",
      status: "ACTIVE",
    });
    const tenant = await User.create({
      name: "Tenant",
      phone: "9876500003",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
    });

    const ownerCookie = await createAuthedCookie(owner);
    const wardenCookie = await createAuthedCookie(warden);

    // Warden cannot delete tenant
    const forbiddenRes = await softDeleteRoute(
      new NextRequest(`http://localhost:3000/api/accounts/${tenant._id}`, {
        method: "DELETE",
        headers: { cookie: wardenCookie, "content-type": "application/json" },
        body: JSON.stringify({ reason: "Nope" }),
      }),
      { params: Promise.resolve({ id: String(tenant._id) }) }
    );
    expect(forbiddenRes.status).toBe(403);

    // Warden cannot view deleted queue
    const listForbidden = await listDeletedRoute(
      new NextRequest("http://localhost:3000/api/accounts/deleted", {
        headers: { cookie: wardenCookie },
      })
    );
    expect(listForbidden.status).toBe(403);

    // Owner cannot delete self
    const selfRes = await softDeleteRoute(
      new NextRequest(`http://localhost:3000/api/accounts/${owner._id}`, {
        method: "DELETE",
        headers: { cookie: ownerCookie, "content-type": "application/json" },
        body: JSON.stringify({ reason: "Oops" }),
      }),
      { params: Promise.resolve({ id: String(owner._id) }) }
    );
    expect(selfRes.status).toBe(400);
  });

  it("soft-deletes an active tenant, releases bed, revokes sessions, hides from lists, and blocks login", async () => {
    const owner = await User.create({
      name: "Owner",
      phone: "9876500011",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    const bed = await RoomBed.create({
      floor: 1,
      roomNumber: "101",
      bedNumber: "A",
      sharingType: "DOUBLE",
      baseRent: 800000,
      status: "VACANT",
    });
    const tenant = await User.create({
      name: "Ravi Kumar",
      phone: "9876500012",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
      roomNumber: "101",
      bedNumber: "A",
      currentBedId: bed._id,
    });
    bed.status = "OCCUPIED";
    bed.currentTenantId = tenant._id;
    await bed.save();

    const ownerCookie = await createAuthedCookie(owner);
    await createAuthedCookie(tenant);

    const before = Date.now();
    const res = await softDeleteRoute(
      new NextRequest(`http://localhost:3000/api/accounts/${tenant._id}`, {
        method: "DELETE",
        headers: { cookie: ownerCookie, "content-type": "application/json" },
        body: JSON.stringify({ reason: "Duplicate entry" }),
      }),
      { params: Promise.resolve({ id: String(tenant._id) }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.releasedBed.roomNumber).toBe("101");

    const updatedTenant = await User.findById(tenant._id).lean();
    expect(updatedTenant.isDeleted).toBe(true);
    expect(updatedTenant.status).toBe("DELETED");
    expect(updatedTenant.previousStatus).toBe("ACTIVE");
    expect(updatedTenant.currentBedId).toBeNull();
    expect(updatedTenant.tokenVersion).toBe(2);
    const purgeDiff = new Date(updatedTenant.scheduledPurgeAt).getTime() - before;
    expect(purgeDiff).toBeGreaterThanOrEqual(ACCOUNT_DELETE_GRACE_MS - 2000);

    // Bed released
    const updatedBed = await RoomBed.findById(bed._id).lean();
    expect(updatedBed.status).toBe("VACANT");
    expect(updatedBed.currentTenantId).toBeNull();

    // Sessions revoked
    const activeTenantSessions = await Session.countDocuments({
      userId: tenant._id,
      revokedAt: null,
    });
    expect(activeTenantSessions).toBe(0);

    // Login blocked
    const loginRes = await loginRoute(
      new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: tenant.phone, pin: "1234" }),
      })
    );
    expect(loginRes.status).toBe(403);

    // Excluded from normal tenant directory even with status=ALL
    const dirRes = await listTenantsRoute(
      new NextRequest("http://localhost:3000/api/tenants?status=ALL", {
        headers: { cookie: ownerCookie },
      })
    );
    const dirJson = await dirRes.json();
    expect(dirJson.data.tenants).toHaveLength(0);

    // Present in deleted accounts queue
    const deletedRes = await listDeletedRoute(
      new NextRequest("http://localhost:3000/api/accounts/deleted?role=TENANT", {
        headers: { cookie: ownerCookie },
      })
    );
    const deletedJson = await deletedRes.json();
    expect(deletedJson.data.accounts).toHaveLength(1);
    expect(deletedJson.data.accounts[0].deleteReason).toBe("Duplicate entry");

    // Audit log recorded
    const log = await AuditLog.findOne({ action: "ACCOUNT_SOFT_DELETED" }).lean();
    expect(log).toBeTruthy();
  });

  it("restores a soft-deleted tenant within 48h and handles bed conflict gracefully", async () => {
    const owner = await User.create({
      name: "Owner",
      phone: "9876500021",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    const bed = await RoomBed.create({
      floor: 1,
      roomNumber: "102",
      bedNumber: "B",
      sharingType: "DOUBLE",
      baseRent: 900000,
      status: "VACANT",
    });
    const tenant = await User.create({
      name: "Amit Sharma",
      phone: "9876500022",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
      roomNumber: "102",
      bedNumber: "B",
      currentBedId: bed._id,
    });
    bed.status = "OCCUPIED";
    bed.currentTenantId = tenant._id;
    await bed.save();

    const ownerCookie = await createAuthedCookie(owner);

    await softDeleteRoute(
      new NextRequest(`http://localhost:3000/api/accounts/${tenant._id}`, {
        method: "DELETE",
        headers: { cookie: ownerCookie, "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: String(tenant._id) }) }
    );

    // Someone else takes the bed before recovery
    const otherTenant = await User.create({
      name: "New Occupant",
      phone: "9876500023",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
      currentBedId: bed._id,
    });
    await RoomBed.updateOne(
      { _id: bed._id },
      { $set: { status: "OCCUPIED", currentTenantId: otherTenant._id } }
    );

    const restoreRes = await restoreRoute(
      new NextRequest(`http://localhost:3000/api/accounts/${tenant._id}/restore`, {
        method: "POST",
        headers: { cookie: ownerCookie },
      }),
      { params: Promise.resolve({ id: String(tenant._id) }) }
    );
    expect(restoreRes.status).toBe(200);
    const restoreJson = await restoreRes.json();
    expect(restoreJson.data.bedConflict).toBe(true);
    expect(restoreJson.data.user.status).toBe("CHECKED_OUT");
    expect(restoreJson.data.user.isDeleted).toBe(false);

    // Other occupant untouched
    const bedAfter = await RoomBed.findById(bed._id).lean();
    expect(String(bedAfter.currentTenantId)).toBe(String(otherTenant._id));
  });

  it("auto-purges expired accounts after 48h while preserving immutable LedgerEntry and AuditLog", async () => {
    const owner = await User.create({
      name: "Owner",
      phone: "9876500031",
      pinHash: hashSecret("1234"),
      role: "OWNER",
      status: "ACTIVE",
    });
    const expiredWarden = await User.create({
      name: "Old Warden",
      phone: "9876500032",
      pinHash: hashSecret("1234"),
      role: "WARDEN",
      status: "DELETED",
      isDeleted: true,
      deletedAt: new Date(Date.now() - 49 * 60 * 60 * 1000),
      scheduledPurgeAt: new Date(Date.now() - 60 * 60 * 1000),
      previousStatus: "ACTIVE",
    });
    const recentWarden = await User.create({
      name: "Recent Warden",
      phone: "9876500033",
      pinHash: hashSecret("1234"),
      role: "WARDEN",
      status: "DELETED",
      isDeleted: true,
      deletedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      scheduledPurgeAt: new Date(Date.now() + 46 * 60 * 60 * 1000),
      previousStatus: "ACTIVE",
    });

    await Notification.create({
      userId: expiredWarden._id,
      title: "Test",
      message: "Should be purged",
      category: "ACCOUNT",
    });
    await LedgerEntry.create({
      txRef: "TX-PURGE-TEST-001",
      type: "WARDEN_SETTLEMENT",
      amount: 500000,
      direction: "CREDIT",
      accountBucket: "WARDEN_CASH",
      staffId: expiredWarden._id,
      createdBy: owner._id,
      description: "Preserved settlement entry",
    });

    const ownerCookie = await createAuthedCookie(owner);

    // Deleted wardens hidden from active warden list
    const wListRes = await listWardensRoute(
      new NextRequest("http://localhost:3000/api/users/warden", {
        headers: { cookie: ownerCookie },
      })
    );
    const wListJson = await wListRes.json();
    expect(wListJson.data.wardens).toHaveLength(0);

    // Expired restore is rejected with 410
    const expRestore = await restoreRoute(
      new NextRequest(`http://localhost:3000/api/accounts/${expiredWarden._id}/restore`, {
        method: "POST",
        headers: { cookie: ownerCookie },
      }),
      { params: Promise.resolve({ id: String(expiredWarden._id) }) }
    );
    expect(expRestore.status).toBe(410);

    // Run worker sweep
    const stats = await purgeExpiredDeletedAccounts({ now: new Date() });
    expect(stats.found).toBe(1);
    expect(stats.purged).toBe(1);
    expect(stats.failed).toBe(0);

    expect(await User.findById(expiredWarden._id)).toBeNull();
    expect(await User.findById(recentWarden._id)).toBeTruthy();
    expect(await Notification.countDocuments({ userId: expiredWarden._id })).toBe(0);

    // Immutable ledger preserved
    const ledger = await LedgerEntry.findOne({ txRef: "TX-PURGE-TEST-001" }).lean();
    expect(ledger).toBeTruthy();

    // Permanent delete audit log recorded
    const purgeLog = await AuditLog.findOne({ action: "ACCOUNT_PERMANENTLY_DELETED" }).lean();
    expect(purgeLog).toBeTruthy();
    expect(purgeLog.metadata.hadFinancialHistory).toBe(true);
    expect(purgeLog.metadata.isAutoPurge).toBe(true);

    // Manual permanent delete requires confirm === "DELETE"
    const badConfirm = await permanentDeleteRoute(
      new NextRequest(`http://localhost:3000/api/accounts/${recentWarden._id}/permanent`, {
        method: "DELETE",
        headers: { cookie: ownerCookie, "content-type": "application/json" },
        body: JSON.stringify({ confirm: "NO" }),
      }),
      { params: Promise.resolve({ id: String(recentWarden._id) }) }
    );
    expect(badConfirm.status).toBe(400);

    const okPurge = await permanentDeleteRoute(
      new NextRequest(`http://localhost:3000/api/accounts/${recentWarden._id}/permanent`, {
        method: "DELETE",
        headers: { cookie: ownerCookie, "content-type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      }),
      { params: Promise.resolve({ id: String(recentWarden._id) }) }
    );
    expect(okPurge.status).toBe(200);
    expect(await User.findById(recentWarden._id)).toBeNull();
  });
});
