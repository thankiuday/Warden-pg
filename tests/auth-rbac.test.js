import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { NextRequest } from "next/server";
import { decodeJwt } from "jose";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import {
  buildSessionCookieOptions,
  decryptSensitive,
  encryptSensitive,
  hashSecret,
  maskKycNumber,
  SESSION_COOKIE_NAME,
  SESSION_TTL_DAYS,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifySecret,
  verifySessionToken,
} from "@/lib/auth.js";
import { computeLockoutMs } from "@/lib/rateLimit.js";
import {
  assertCanAccessFile,
  assertTenantSelfOrStaff,
  buildClaimScopeFilter,
  buildTicketScopeFilter,
} from "@/lib/rbac.js";
import { POST as loginPost } from "@/app/api/auth/login/route.js";
import { GET as meGet } from "@/app/api/auth/me/route.js";
import { Session, Ticket, User } from "@/models/index.js";

describe("Authentication, Encryption & RBAC", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("hashes and verifies 4-digit PINs securely with scrypt", () => {
    const hash = hashSecret("4829");
    expect(hash).toMatch(/^scrypt\$/);
    expect(verifySecret("4829", hash)).toBe(true);
    expect(verifySecret("1111", hash)).toBe(false);
  });

  it("encrypts KYC IDs with AES-256-GCM and masks for UI display", () => {
    const raw = "123456789012";
    const enc = encryptSensitive(raw);
    expect(enc).not.toContain(raw);
    expect(decryptSensitive(enc)).toBe(raw);
    expect(maskKycNumber(raw)).toBe("XXXXXXXX-9012");
  });

  it("signs and verifies JWT session tokens with 30-day TTL", async () => {
    expect(SESSION_TTL_DAYS).toBe(30);
    expect(SESSION_TTL_SECONDS).toBe(30 * 24 * 60 * 60);

    const token = await signSessionToken({
      userId: "507f1f77bcf86cd799439011",
      role: "WARDEN",
      jti: "test-jti-123",
      tokenVersion: 2,
    });
    const decoded = await verifySessionToken(token);
    expect(decoded.userId).toBe("507f1f77bcf86cd799439011");
    expect(decoded.role).toBe("WARDEN");
    expect(decoded.jti).toBe("test-jti-123");
    expect(decoded.tokenVersion).toBe(2);

    const rawClaims = decodeJwt(token);
    expect(rawClaims.exp - rawClaims.iat).toBe(SESSION_TTL_SECONDS);
  });

  it("builds persistent 30-day cookie options and clears cookies on maxAge 0", () => {
    const before = Date.now();
    const opts = buildSessionCookieOptions();
    expect(opts.name).toBe(SESSION_COOKIE_NAME);
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe("lax");
    expect(opts.path).toBe("/");
    expect(opts.maxAge).toBe(30 * 24 * 60 * 60);
    expect(opts.expires).toBeInstanceOf(Date);
    expect(opts.expires.getTime()).toBeGreaterThanOrEqual(
      before + SESSION_TTL_SECONDS * 1000 - 1000
    );

    const cleared = buildSessionCookieOptions(0);
    expect(cleared.maxAge).toBe(0);
    expect(cleared.expires.getTime()).toBe(0);
  });

  it("persists login sessions for 30 days across OWNER, WARDEN, and TENANT roles", async () => {
    const accounts = [
      { role: "OWNER", phone: "9876500001", name: "Owner Test" },
      { role: "WARDEN", phone: "9876500002", name: "Warden Test" },
      { role: "TENANT", phone: "9876500003", name: "Tenant Test" },
    ];

    for (const acc of accounts) {
      await User.create({
        name: acc.name,
        phone: acc.phone,
        pinHash: hashSecret("1234"),
        role: acc.role,
        status: "ACTIVE",
      });

      const before = Date.now();
      const req = new NextRequest("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: acc.phone, pin: "1234" }),
      });
      const res = await loginPost(req);
      expect(res.status).toBe(200);

      const cookie = res.cookies.get(SESSION_COOKIE_NAME);
      expect(cookie).toBeTruthy();
      expect(cookie.maxAge).toBe(SESSION_TTL_SECONDS);
      expect(cookie.httpOnly).toBe(true);
      expect(cookie.sameSite).toBe("lax");
      expect(cookie.path).toBe("/");
      expect(new Date(cookie.expires).getTime()).toBeGreaterThanOrEqual(
        before + SESSION_TTL_SECONDS * 1000 - 2000
      );

      const decoded = await verifySessionToken(cookie.value);
      const sessionDoc = await Session.findOne({ jti: decoded.jti }).lean();
      expect(sessionDoc).toBeTruthy();
      expect(sessionDoc.role).toBe(acc.role);
      const ttlMs = new Date(sessionDoc.expiresAt).getTime() - before;
      expect(ttlMs).toBeGreaterThanOrEqual(SESSION_TTL_SECONDS * 1000 - 2000);
      expect(ttlMs).toBeLessThanOrEqual(SESSION_TTL_SECONDS * 1000 + 5000);
    }
  });

  it("clears the session cookie on /api/auth/me when the session is revoked or user is inactive", async () => {
    const user = await User.create({
      name: "Revoke Test",
      phone: "9876500010",
      pinHash: hashSecret("4321"),
      role: "TENANT",
      status: "ACTIVE",
    });

    const jti = "revoked-jti-test";
    await Session.create({
      jti,
      userId: user._id,
      role: user.role,
      expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
      revokedAt: new Date(),
    });

    const token = await signSessionToken({
      userId: user._id,
      role: user.role,
      jti,
      tokenVersion: user.tokenVersion,
    });

    const revokedReq = new NextRequest("http://localhost:3000/api/auth/me", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });
    const revokedRes = await meGet(revokedReq);
    expect(revokedRes.status).toBe(401);
    const clearedCookie = revokedRes.cookies.get(SESSION_COOKIE_NAME);
    expect(clearedCookie).toBeTruthy();
    expect(clearedCookie.maxAge).toBe(0);

    // Active session doc, but user deactivated
    const inactiveJti = "inactive-user-jti-test";
    user.status = "INACTIVE";
    await user.save();
    await Session.create({
      jti: inactiveJti,
      userId: user._id,
      role: user.role,
      expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
      revokedAt: null,
    });
    const inactiveToken = await signSessionToken({
      userId: user._id,
      role: user.role,
      jti: inactiveJti,
      tokenVersion: user.tokenVersion,
    });
    const inactiveReq = new NextRequest("http://localhost:3000/api/auth/me", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${inactiveToken}` },
    });
    const inactiveRes = await meGet(inactiveReq);
    expect(inactiveRes.status).toBe(403);
    const inactiveCleared = inactiveRes.cookies.get(SESSION_COOKIE_NAME);
    expect(inactiveCleared).toBeTruthy();
    expect(inactiveCleared.maxAge).toBe(0);
  });

  it("applies progressive lockout durations for failed logins", () => {
    expect(computeLockoutMs(1)).toBe(0);
    expect(computeLockoutMs(2)).toBe(0);
    expect(computeLockoutMs(3)).toBe(30_000);
    expect(computeLockoutMs(4)).toBe(120_000);
    expect(computeLockoutMs(5)).toBe(900_000);
  });

  it("isolates tenants from accessing another tenant profile", () => {
    const tenantA = { _id: "aaa", role: "TENANT" };
    expect(() => assertTenantSelfOrStaff(tenantA, "aaa")).not.toThrow();
    expect(() => assertTenantSelfOrStaff(tenantA, "bbb")).toThrow(/Access denied/i);
  });

  it("enforces DIRECT_OWNER ticket confidentiality at model & query scope level", async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const ticket = await Ticket.create({
      ticketCode: "TKT-TEST-001",
      tenantId,
      tenantName: "Test Tenant",
      monthKey: "2026-12",
      category: "DIRECT_OWNER",
      isPrivateToOwner: false, // Even if caller tries false, schema pre-validate forces true
      subject: "Confidential concern",
      description: "Private escalation directly to property owner",
    });

    expect(ticket.isPrivateToOwner).toBe(true);

    const wardenFilter = buildTicketScopeFilter({ _id: "w1", role: "WARDEN" });
    const wardenVisible = await Ticket.find(wardenFilter).lean();
    expect(wardenVisible.length).toBe(0);

    const ownerFilter = buildTicketScopeFilter({ _id: "o1", role: "OWNER" });
    const ownerVisible = await Ticket.find(ownerFilter).lean();
    expect(ownerVisible.length).toBe(1);
  });

  it("blocks Warden from accessing KYC docs and Owner QR payment claims", () => {
    const warden = { _id: "w1", role: "WARDEN" };
    expect(buildClaimScopeFilter(warden)).toEqual({ paidTo: "WARDEN" });
    expect(() => assertCanAccessFile(warden, "KYC", { _id: "t1" })).toThrow(/Restricted/i);
    expect(() =>
      assertCanAccessFile(warden, "PAYMENT_CLAIM", { paidTo: "OWNER", tenantId: "t1" })
    ).toThrow(/cannot access/i);
    expect(() =>
      assertCanAccessFile(warden, "PAYMENT_CLAIM", { paidTo: "WARDEN", tenantId: "t1" })
    ).not.toThrow();
  });
});
