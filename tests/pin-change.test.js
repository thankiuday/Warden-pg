import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { clearTestDb, setupTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { POST as changePin } from "@/app/api/auth/pin-change/route.js";
import { Session, User } from "@/models/index.js";
import { hashSecret, SESSION_COOKIE_NAME, signSessionToken, verifySecret } from "@/lib/auth.js";

async function makePinChangeRequest(user, jti, body, ip = "127.0.0.10") {
  const token = await signSessionToken({
    userId: user._id,
    role: user.role,
    jti,
    tokenVersion: user.tokenVersion || 1,
  });
  return new NextRequest("http://localhost/api/auth/pin-change", {
    method: "POST",
    headers: {
      cookie: `${SESSION_COOKIE_NAME}=${token}`,
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/pin-change", () => {
  let tenant;
  const currentJti = "sess-current-device";
  const otherJti = "sess-other-device";

  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    tenant = await User.create({
      name: "Pin Tenant",
      phone: "9876700001",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
    });
    await Session.create([
      { jti: currentJti, userId: tenant._id, role: "TENANT", expiresAt: new Date(Date.now() + 3600_000) },
      { jti: otherJti, userId: tenant._id, role: "TENANT", expiresAt: new Date(Date.now() + 3600_000) },
    ]);
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("rejects wrong current PIN (401) and identical new PIN (400)", async () => {
    const reqWrong = await makePinChangeRequest(tenant, currentJti, {
      currentPin: "9999",
      newPin: "5678",
    }, "10.0.0.1");
    const resWrong = await changePin(reqWrong);
    expect(resWrong.status).toBe(401);

    const reqSame = await makePinChangeRequest(tenant, currentJti, {
      currentPin: "1234",
      newPin: "1234",
    }, "10.0.0.2");
    const resSame = await changePin(reqSame);
    expect(resSame.status).toBe(400);
  });

  it("updates PIN hash, keeps current session active, and revokes all other sessions", async () => {
    const req = await makePinChangeRequest(tenant, currentJti, {
      currentPin: "1234",
      newPin: "5678",
    }, "10.0.0.3");
    const res = await changePin(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.revokedOtherSessions).toBe(1);

    const updated = await User.findById(tenant._id).select("+pinHash").lean();
    expect(verifySecret("5678", updated.pinHash)).toBe(true);
    expect(verifySecret("1234", updated.pinHash)).toBe(false);

    const currSess = await Session.findOne({ jti: currentJti }).lean();
    const otherSess = await Session.findOne({ jti: otherJti }).lean();
    expect(currSess.revokedAt).toBeNull();
    expect(otherSess.revokedAt).not.toBeNull();
  });

  it("rate limits excessive attempts per account (429)", async () => {
    const limitUser = await User.create({
      name: "Rate Tenant",
      phone: "9876700099",
      pinHash: hashSecret("1234"),
      role: "TENANT",
      status: "ACTIVE",
    });
    const jti = "sess-rate-limit";
    await Session.create({
      jti,
      userId: limitUser._id,
      role: "TENANT",
      expiresAt: new Date(Date.now() + 3600_000),
    });

    let lastStatus = 0;
    for (let i = 0; i < 6; i += 1) {
      const req = await makePinChangeRequest(limitUser, jti, {
        currentPin: "0000",
        newPin: "5678",
      }, `10.0.1.${i + 1}`);
      const res = await changePin(req);
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
