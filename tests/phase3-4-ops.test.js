import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { setupTestDb, clearTestDb, teardownTestDb } from "./helpers/dbTestEnv.js";
import { hashSecret, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth.js";
import { createLedgerEntry } from "@/lib/ledger.js";
import { POST as checklistPost, GET as checklistGet } from "@/app/api/checklists/route.js";
import { GET as agreementGet, POST as agreementAccept } from "@/app/api/tenants/[id]/agreement/route.js";
import { GET as policeGet } from "@/app/api/tenants/[id]/police-verification/route.js";
import { PUT as messMenuPut } from "@/app/api/mess/menu/route.js";
import { POST as messSkipPost, GET as messSkipGet } from "@/app/api/mess/skips/route.js";
import { POST as assetPost } from "@/app/api/assets/route.js";
import { PATCH as assetPatch } from "@/app/api/assets/[id]/route.js";
import { POST as salaryPost } from "@/app/api/staff/salaries/route.js";
import { GET as pnlGet } from "@/app/api/analytics/pnl/route.js";
import { POST as leadPost } from "@/app/api/leads/route.js";
import { PATCH as leadPatch } from "@/app/api/leads/[id]/route.js";
import { POST as visitorPost } from "@/app/api/visitors/route.js";
import { PATCH as visitorPatch } from "@/app/api/visitors/[id]/route.js";
import { GET as searchGet } from "@/app/api/search/route.js";
import { POST as ticketRatePost } from "@/app/api/tickets/[id]/rating/route.js";
import { POST as noticeReadPost } from "@/app/api/announcements/[id]/read/route.js";
import {
  Announcement,
  Building,
  BuildingUtilityBill,
  Expense,
  LedgerEntry,
  PgSettings,
  Session,
  StaffContact,
  Ticket,
  User,
} from "@/models/index.js";

async function createAuthedUser(overrides = {}) {
  const user = await User.create({
    name: "Test User",
    phone: `98765${Math.floor(10000 + Math.random() * 89999)}`,
    email: "",
    pinHash: hashSecret("4321"),
    role: "TENANT",
    status: "ACTIVE",
    ...overrides,
  });
  const jti = crypto.randomUUID();
  await Session.create({
    jti,
    userId: user._id,
    role: user.role,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
  const token = await signSessionToken({
    userId: user._id,
    role: user.role,
    jti,
    tokenVersion: user.tokenVersion || 1,
  });
  return { user, token };
}

function reqJson(url, { method = "POST", body, token } = {}) {
  const headers = {
    "content-type": "application/json",
    host: "localhost:3000",
    origin: "http://localhost:3000",
  };
  if (token) headers.cookie = `${SESSION_COOKIE_NAME}=${token}`;
  return new NextRequest(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Phase 3 & 4 Trust, Compliance, Operations & Analytics", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    await PgSettings.create({ singletonKey: "DEFAULT", pgName: "Full PG", noticePeriodDays: 30 });
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("handles checklists, agreement acceptance, and Owner-only police verification sheet", async () => {
    const owner = await createAuthedUser({ role: "OWNER", phone: "9000100001" });
    const warden = await createAuthedUser({ role: "WARDEN", phone: "9000100002" });
    const tenant = await createAuthedUser({ name: "Karan", phone: "9000100003", roomNumber: "101", bedNumber: "A", monthlyRent: 800000 });
    const other = await createAuthedUser({ name: "Other", phone: "9000100004" });

    // Checklist creation & isolation
    const clRes = await checklistPost(
      reqJson("http://localhost:3000/api/checklists", {
        token: warden.token,
        body: {
          type: "MOVE_IN",
          tenantId: String(tenant.user._id),
          items: [{ name: "AC Remote", condition: "GOOD" }, { name: "Cupboard Key", condition: "GOOD" }],
        },
      })
    );
    expect(clRes.status).toBe(201);
    const otherGet = await (await checklistGet(reqJson("http://localhost:3000/api/checklists", { method: "GET", token: other.token }))).json();
    expect(otherGet.data.checklists).toHaveLength(0);

    // Agreement HTML + digital accept
    const accRes = await agreementAccept(
      reqJson(`http://localhost:3000/api/tenants/${tenant.user._id}/agreement`, { token: tenant.token }),
      { params: Promise.resolve({ id: String(tenant.user._id) }) }
    );
    expect(accRes.status).toBe(200);
    const agrHtml = await (await agreementGet(reqJson(`http://localhost:3000/api/tenants/${tenant.user._id}/agreement`, { method: "GET", token: tenant.token }), { params: Promise.resolve({ id: String(tenant.user._id) }) })).text();
    expect(agrHtml).toContain("Digitally Accepted");

    // Police verification Owner-only
    const wPol = await policeGet(reqJson(`http://localhost:3000/api/tenants/${tenant.user._id}/police-verification`, { method: "GET", token: warden.token }), { params: Promise.resolve({ id: String(tenant.user._id) }) });
    expect(wPol.status).toBe(403);
    const oPol = await policeGet(reqJson(`http://localhost:3000/api/tenants/${tenant.user._id}/police-verification`, { method: "GET", token: owner.token }), { params: Promise.resolve({ id: String(tenant.user._id) }) });
    expect(oPol.status).toBe(200);
    expect(await oPol.text()).toContain("Police Verification");
  });

  it("handles mess menu, meal skips headcount, and asset service scheduling", async () => {
    const owner = await createAuthedUser({ role: "OWNER", phone: "9000200001" });
    const t1 = await createAuthedUser({ name: "T1", phone: "9000200002" });
    await createAuthedUser({ name: "T2", phone: "9000200003" });

    const menuRes = await messMenuPut(
      reqJson("http://localhost:3000/api/mess/menu", {
        method: "PUT",
        token: owner.token,
        body: { enabled: true, days: [{ day: "MON", breakfast: "Poha", lunch: "Dal Rice", dinner: "Roti Sabzi" }] },
      })
    );
    expect(menuRes.status).toBe(200);

    await messSkipPost(
      reqJson("http://localhost:3000/api/mess/skips", {
        token: t1.token,
        body: { dateKey: "2027-01-01", mealType: "LUNCH", skipped: true },
      })
    );
    const stats = await (await messSkipGet(reqJson("http://localhost:3000/api/mess/skips?dateKey=2027-01-01", { method: "GET", token: owner.token }))).json();
    expect(stats.data.skippedCounts.LUNCH).toBe(1);
    expect(stats.data.expectedCounts.LUNCH).toBe(1); // 2 tenants - 1 skipping = 1

    const assetRes = await assetPost(
      reqJson("http://localhost:3000/api/assets", {
        token: owner.token,
        body: { title: "RO Filter Change", category: "RO_FILTER", intervalDays: 90, nextDueDate: "2027-01-10" },
      })
    );
    expect(assetRes.status).toBe(201);
    const assetId = (await assetRes.json()).data.asset._id;
    const srvRes = await assetPatch(
      reqJson(`http://localhost:3000/api/assets/${assetId}`, { method: "PATCH", token: owner.token, body: { markServiced: true } }),
      { params: Promise.resolve({ id: assetId }) }
    );
    expect(srvRes.status).toBe(200);
    expect((await srvRes.json()).data.asset.lastServicedAt).toBeTruthy();
  });

  it("handles staff salaries, building P&L, leads, visitors, RBAC search, ticket ratings, and notice read receipts", async () => {
    const owner = await createAuthedUser({ role: "OWNER", phone: "9000300001" });
    const warden = await createAuthedUser({ role: "WARDEN", phone: "9000300002" });
    const tenant = await createAuthedUser({ name: "Meera", phone: "9000300003", roomNumber: "201" });
    const b1 = await Building.create({ name: "Main PG", code: "MP" });
    const staff = await StaffContact.create({ name: "Raju Cook", role: "COOK", callNumber: "9876543210", buildingId: b1._id });

    // Salary (Owner only) + EXPENSE ledger entry
    expect((await salaryPost(reqJson("http://localhost:3000/api/staff/salaries", { token: warden.token, body: { staffId: String(staff._id), amountRupees: 1000 } }))).status).toBe(403);
    const salRes = await salaryPost(reqJson("http://localhost:3000/api/staff/salaries", { token: owner.token, body: { staffId: String(staff._id), buildingId: String(b1._id), billingMonth: "2027-01", amountRupees: 15000 } }));
    expect(salRes.status).toBe(201);
    expect(await LedgerEntry.countDocuments({ type: "EXPENSE", amount: 1500000 })).toBe(1);

    // Building P&L math: Rent (50000) - Bi-monthly Utility share (10000/2 = 5000) - Expense (2000) - Salary (15000) = 28000
    await createLedgerEntry({ type: "RENT_COLLECTION", amount: 5000000, direction: "CREDIT", accountBucket: "OWNER_UPI", buildingId: b1._id, billingMonth: "2027-01", createdBy: owner.user._id, description: "Rent" });
    await BuildingUtilityBill.create({ buildingId: b1._id, buildingName: "Main PG", billingCycle: "BI_MONTHLY", periodStart: "2027-01", periodEnd: "2027-02", billAmountPaise: 1000000, recordedBy: owner.user._id });
    await Expense.create({ buildingId: b1._id, billingMonth: "2027-01", amount: 200000, category: "MAINTENANCE", note: "Pipe fix", loggedBy: owner.user._id, approvalStatus: "APPROVED" });

    const pnlJson = await (await pnlGet(reqJson("http://localhost:3000/api/analytics/pnl?billingMonth=2027-01", { method: "GET", token: owner.token }))).json();
    expect(pnlJson.data.totals.netProfitPaise).toBe(5000000 - 500000 - 200000 - 1500000);

    // Leads CRUD
    const ldRes = await leadPost(reqJson("http://localhost:3000/api/leads", { token: warden.token, body: { name: "Neha", phone: "9898989898", preferredRoomType: "AC" } }));
    const ldId = (await ldRes.json()).data.lead._id;
    expect((await leadPatch(reqJson(`http://localhost:3000/api/leads/${ldId}`, { method: "PATCH", token: warden.token, body: { status: "CONVERTED" } }), { params: Promise.resolve({ id: ldId }) })).status).toBe(200);

    // Visitors & Tenant restriction
    expect((await visitorPost(reqJson("http://localhost:3000/api/visitors", { token: tenant.token, body: { kind: "VISITOR", visitorName: "Friend" } }))).status).toBe(403);
    const visRes = await visitorPost(reqJson("http://localhost:3000/api/visitors", { token: warden.token, body: { kind: "VISITOR", visitorName: "Courier", roomNumber: "201" } }));
    const visId = (await visRes.json()).data.log._id;
    expect((await visitorPatch(reqJson(`http://localhost:3000/api/visitors/${visId}`, { method: "PATCH", token: warden.token, body: { status: "CLOSED" } }), { params: Promise.resolve({ id: visId }) })).status).toBe(200);

    // Global Quick Search hides DIRECT_OWNER ticket from Warden
    const privTkt = await Ticket.create({ ticketCode: "TKT-PRIV-1", tenantId: tenant.user._id, tenantName: "Meera", roomNumber: "201", bedNumber: "A", monthKey: "2027-01", category: "DIRECT_OWNER", isPrivateToOwner: true, subject: "SecretIssue", description: "Private", status: "RESOLVED" });
    const wSearch = await (await searchGet(reqJson("http://localhost:3000/api/search?q=SecretIssue", { method: "GET", token: warden.token }))).json();
    expect(wSearch.data.results.tickets).toHaveLength(0);
    const oSearch = await (await searchGet(reqJson("http://localhost:3000/api/search?q=SecretIssue", { method: "GET", token: owner.token }))).json();
    expect(oSearch.data.results.tickets).toHaveLength(1);

    // Ticket feedback rating
    const rateRes = await ticketRatePost(reqJson(`http://localhost:3000/api/tickets/${privTkt._id}/rating`, { token: tenant.token, body: { rating: 5, comment: "Resolved quickly!" } }), { params: Promise.resolve({ id: String(privTkt._id) }) });
    expect(rateRes.status).toBe(200);
    expect((await rateRes.json()).data.ticket.rating).toBe(5);

    // Notice read receipt
    const notice = await Announcement.create({ title: "Water Cut", message: "Tomorrow 9 AM", createdBy: owner.user._id });
    const readJson = await (await noticeReadPost(reqJson(`http://localhost:3000/api/announcements/${notice._id}/read`, { token: tenant.token }), { params: Promise.resolve({ id: String(notice._id) }) })).json();
    expect(readJson.data.readCount).toBe(1);
  });
});
