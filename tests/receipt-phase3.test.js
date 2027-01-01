import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { clearTestDb, setupTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { GET as getReceipt } from "@/app/api/claims/[id]/receipt/route.js";
import {
  Building,
  PaymentClaim,
  PaymentReceiver,
  PgSettings,
  Room,
  RoomBed,
  Session,
  User,
} from "@/models/index.js";
import { hashSecret, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth.js";
import { onboardTenant } from "@/lib/services/tenantLifecycleService.js";
import { submitPaymentClaim, verifyPaymentClaim } from "@/lib/services/billingService.js";

async function makeAuthRequest(url, user) {
  const jti = `jti-${String(user._id)}-${Math.random().toString(36).slice(2, 8)}`;
  await Session.create({
    jti,
    userId: user._id,
    role: user.role,
    expiresAt: new Date(Date.now() + 3600_000),
  });
  const token = await signSessionToken({
    userId: user._id,
    role: user.role,
    jti,
    tokenVersion: user.tokenVersion || 1,
  });
  return new NextRequest(url, {
    headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
  });
}

describe("Phase 3 Printable Rent Receipt Authorization & XSS Escaping", () => {
  let owner, wardenA, tenantB, tenantOther, approvedClaim, pendingClaim;

  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    await PgSettings.create({ singletonKey: "DEFAULT", pgName: "Safe <PG>", requirePaymentScreenshot: false });
    owner = await User.create({ name: "Owner", phone: "9876600001", pinHash: hashSecret("1234"), role: "OWNER", status: "ACTIVE" });
    const bldgA = await Building.create({ name: "Block A", code: "BA" });
    const bldgB = await Building.create({ name: "Block B", code: "BB" });
    wardenA = await User.create({
      name: "Warden A",
      phone: "9876600002",
      pinHash: hashSecret("1234"),
      role: "WARDEN",
      status: "ACTIVE",
      assignedBuildingIds: [bldgA._id],
    });
    const roomB = await Room.create({ buildingId: bldgB._id, floor: 1, roomNumber: "101", sharingType: "DOUBLE", baseRent: 800000 });
    const bedB1 = await RoomBed.create({ buildingId: bldgB._id, roomId: roomB._id, floor: 1, roomNumber: "101", bedNumber: "A", sharingType: "DOUBLE", baseRent: 800000 });
    const bedB2 = await RoomBed.create({ buildingId: bldgB._id, roomId: roomB._id, floor: 1, roomNumber: "101", bedNumber: "B", sharingType: "DOUBLE", baseRent: 800000 });

    const ob1 = await onboardTenant({
      actor: owner,
      data: {
        bedId: String(bedB1._id),
        name: "Alice <script>alert(1)</script>",
        phone: "9876600011",
        pin: "4321",
        guardianName: "Parent",
        guardianPhone: "9876600012",
        permanentAddress: "123 Street",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 8000,
        securityDepositRupees: 8000,
      },
    });
    tenantB = ob1.tenant;

    const ob2 = await onboardTenant({
      actor: owner,
      data: {
        bedId: String(bedB2._id),
        name: "Bob",
        phone: "9876600021",
        pin: "4321",
        guardianName: "Parent",
        guardianPhone: "9876600022",
        permanentAddress: "123 Street",
        joiningDate: "2026-12-01",
        monthlyRentRupees: 8000,
        securityDepositRupees: 8000,
      },
    });
    tenantOther = ob2.tenant;

    const wRec = await PaymentReceiver.create({ role: "WARDEN", receiverName: "WQR", upiId: "w@upi", isActive: true });
    const c1 = await submitPaymentClaim({
      actor: tenantB,
      data: { subscriptionId: String(ob1.subscription._id), amountRupees: 2000, paidTo: "WARDEN", receiverId: String(wRec._id), utrNumber: "123456789012" },
    });
    const verified = await verifyPaymentClaim({ actor: owner, claimId: String(c1._id), decision: "APPROVE" });
    approvedClaim = verified.claim;

    pendingClaim = await submitPaymentClaim({
      actor: tenantB,
      data: { subscriptionId: String(ob1.subscription._id), amountRupees: 500, paidTo: "WARDEN", receiverId: String(wRec._id), utrNumber: "987654321098" },
    });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("allows owning tenant & owner, escapes HTML with strict CSP, and blocks other tenant, cross-building warden, and pending claims", async () => {
    // Owning tenant -> 200 + escaped HTML + strict CSP
    const reqOwn = await makeAuthRequest(`http://localhost/api/claims/${approvedClaim._id}/receipt`, tenantB);
    const resOwn = await getReceipt(reqOwn, { params: Promise.resolve({ id: String(approvedClaim._id) }) });
    expect(resOwn.status).toBe(200);
    expect(resOwn.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await resOwn.text();
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Block B");
    expect(html).toContain(approvedClaim.receiptNumber);

    // Other tenant -> 403
    const reqOther = await makeAuthRequest(`http://localhost/api/claims/${approvedClaim._id}/receipt`, tenantOther);
    const resOther = await getReceipt(reqOther, { params: Promise.resolve({ id: String(approvedClaim._id) }) });
    expect(resOther.status).toBe(403);

    // Restricted Warden A -> 403 on Building B claim
    const reqWarden = await makeAuthRequest(`http://localhost/api/claims/${approvedClaim._id}/receipt`, wardenA);
    const resWarden = await getReceipt(reqWarden, { params: Promise.resolve({ id: String(approvedClaim._id) }) });
    expect(resWarden.status).toBe(403);

    // Pending claim -> 400
    const reqPending = await makeAuthRequest(`http://localhost/api/claims/${pendingClaim._id}/receipt`, owner);
    const resPending = await getReceipt(reqPending, { params: Promise.resolve({ id: String(pendingClaim._id) }) });
    expect(resPending.status).toBe(400);
  });
});
