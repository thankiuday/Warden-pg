import mongoose from "mongoose";
import { AppError } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { getIstCalendarParts, parseIstDateString } from "@/lib/ist.js";
import { createLedgerEntry } from "@/lib/ledger.js";
import { formatINR, rupeesToPaise } from "@/lib/money.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter } from "@/lib/rbac.js";
import { LedgerEntry, TenantStay, User } from "@/models/index.js";

/**
 * Reconcile SECURITY_DEPOSIT ledger entries per tenant.
 * Returns Map<tenantIdString, { collected, refunded, retained, netHeld, entries[] }>.
 */
export async function aggregateDepositLedgerByTenant(tenantIds = null) {
  const match = { accountBucket: "SECURITY_DEPOSIT" };
  if (Array.isArray(tenantIds)) {
    const valid = tenantIds
      .filter((id) => mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    match.tenantId = { $in: valid };
  }

  const entries = await LedgerEntry.find(match).sort({ occurredAt: -1 }).lean();
  const map = new Map();

  for (const e of entries) {
    if (!e.tenantId) continue;
    const key = String(e.tenantId);
    let row = map.get(key);
    if (!row) {
      row = { collected: 0, refunded: 0, retained: 0, netHeld: 0, hasReceipt: false, entries: [] };
      map.set(key, row);
    }
    if (e.type === "DEPOSIT_RECEIPT" && e.direction === "CREDIT") {
      row.collected += Number(e.amount || 0);
      row.hasReceipt = true;
    } else if (e.type === "DEPOSIT_REFUND" && e.direction === "DEBIT") {
      row.refunded += Number(e.amount || 0);
    } else if (e.type === "ADJUSTMENT" && e.direction === "DEBIT") {
      row.retained += Number(e.amount || 0);
    }
    row.entries.push(e);
  }

  for (const row of map.values()) {
    row.netHeld = Math.max(0, row.collected - row.refunded - row.retained);
  }

  return { map, entries };
}

/**
 * Compute deposit overview for Owner (/owner/deposits) and Reports reconciliation.
 */
export async function getDepositsOverview({
  actor,
  buildingId = "",
  statusFilter = "ALL",
  search = "",
} = {}) {
  const bScope = buildBuildingScopeFilter(actor, "currentBuildingId");
  const userFilter = { role: "TENANT", isDeleted: { $ne: true }, ...bScope };
  if (buildingId && buildingId !== "ALL" && mongoose.isValidObjectId(buildingId)) {
    userFilter.currentBuildingId = new mongoose.Types.ObjectId(buildingId);
  }

  const tenants = await User.find(userFilter)
    .select(
      "name phone currentBuildingId buildingName roomNumber bedNumber status joiningDate checkoutDate securityDeposit depositStatus depositTerms depositCollectedAt depositPaymentMode depositPaymentRef depositReceivedBy"
    )
    .sort({ createdAt: -1 })
    .lean();

  const tenantIds = tenants.map((t) => t._id);
  const [{ map: ledgerMap, entries: rawLedgerEntries }, stays] = await Promise.all([
    aggregateDepositLedgerByTenant(tenantIds),
    TenantStay.find({ tenantId: { $in: tenantIds } })
      .sort({ checkInDate: -1 })
      .lean(),
  ]);

  const stayByTenant = new Map();
  for (const st of stays) {
    const key = String(st.tenantId);
    if (!stayByTenant.has(key)) stayByTenant.set(key, st);
  }

  const records = [];
  let totalHeld = 0;
  let totalPendingCollection = 0;
  let totalRefundPending = 0;
  let totalRefunded = 0;
  let totalRetained = 0;

  for (const t of tenants) {
    const key = String(t._id);
    const l = ledgerMap.get(key) || {
      collected: 0,
      refunded: 0,
      retained: 0,
      netHeld: 0,
      hasReceipt: false,
    };
    const latestStay = stayByTenant.get(key) || null;
    const cs = latestStay?.checkoutSettlement || null;
    const agreed = Number(t.securityDeposit || 0);

    // Derive effective deposit status for legacy + new records consistently
    let depositStatus = t.depositStatus || "NOT_APPLICABLE";
    if (depositStatus === "NOT_APPLICABLE") {
      if (l.netHeld > 0) depositStatus = "HELD";
      else if (agreed > 0 && !l.hasReceipt && t.status === "ACTIVE") depositStatus = "PENDING_COLLECTION";
      else if (l.refunded > 0) depositStatus = "REFUNDED";
    }

    const effectiveHeld = l.hasReceipt ? l.netHeld : depositStatus === "HELD" ? agreed : 0;
    const pendingCollectionAmount =
      depositStatus === "PENDING_COLLECTION" ? Math.max(0, agreed - l.collected) : 0;
    const refundPendingAmount =
      depositStatus === "REFUND_PENDING" ? Math.max(0, Number(cs?.netRefund ?? l.netHeld ?? 0)) : 0;

    if (depositStatus === "NOT_APPLICABLE" && agreed === 0 && l.collected === 0 && l.refunded === 0) {
      continue;
    }

    if (depositStatus === "HELD") totalHeld += effectiveHeld;
    if (depositStatus === "PENDING_COLLECTION") totalPendingCollection += pendingCollectionAmount;
    if (depositStatus === "REFUND_PENDING") totalRefundPending += refundPendingAmount;
    totalRefunded += l.refunded;
    totalRetained += l.retained;

    records.push({
      tenantId: key,
      name: t.name,
      phone: t.phone,
      buildingId: t.currentBuildingId ? String(t.currentBuildingId) : null,
      buildingName: t.buildingName || "",
      roomNumber: t.roomNumber || "",
      bedNumber: t.bedNumber || "",
      tenantStatus: t.status,
      joiningDate: t.joiningDate || null,
      checkoutDate: t.checkoutDate || null,
      agreedDepositPaise: agreed,
      collectedPaise: l.collected,
      refundedPaise: l.refunded,
      retainedPaise: l.retained,
      netHeldPaise: effectiveHeld,
      pendingCollectionPaise: pendingCollectionAmount,
      refundPendingPaise: refundPendingAmount,
      depositStatus,
      depositTerms: t.depositTerms || "",
      depositCollectedAt: t.depositCollectedAt || null,
      depositPaymentMode: t.depositPaymentMode || "",
      depositPaymentRef: t.depositPaymentRef || "",
      depositReceivedBy: t.depositReceivedBy || "",
      checkoutSettlement: cs,
    });
  }

  const q = String(search || "").trim().toLowerCase();
  const filteredRecords = records.filter((r) => {
    if (statusFilter && statusFilter !== "ALL") {
      if (statusFilter === "PENDING") {
        if (r.depositStatus !== "PENDING_COLLECTION" && r.depositStatus !== "REFUND_PENDING") {
          return false;
        }
      } else if (r.depositStatus !== statusFilter) {
        return false;
      }
    }
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      r.phone.includes(q) ||
      r.roomNumber.toLowerCase().includes(q) ||
      r.buildingName.toLowerCase().includes(q)
    );
  });

  const tenantLookup = new Map(tenants.map((t) => [String(t._id), t]));
  const ledgerHistory = rawLedgerEntries
    .filter((e) => e.tenantId && tenantLookup.has(String(e.tenantId)))
    .map((e) => {
      const u = tenantLookup.get(String(e.tenantId));
      return {
        _id: String(e._id),
        txRef: e.txRef,
        type: e.type,
        direction: e.direction,
        amount: e.amount,
        billingMonth: e.billingMonth,
        occurredAt: e.occurredAt,
        description: e.description,
        tenantId: String(e.tenantId),
        tenantName: u?.name || "Tenant",
        buildingName: u?.buildingName || "",
        roomNumber: u?.roomNumber || "",
        bedNumber: u?.bedNumber || "",
      };
    });

  return {
    summary: {
      totalHeld,
      heldCount: records.filter((r) => r.depositStatus === "HELD").length,
      totalPendingCollection,
      pendingCollectionCount: records.filter((r) => r.depositStatus === "PENDING_COLLECTION").length,
      totalRefundPending,
      refundPendingCount: records.filter((r) => r.depositStatus === "REFUND_PENDING").length,
      totalRefunded,
      totalRetained,
      totalRecords: records.length,
    },
    records: filteredRecords,
    allRecords: records,
    ledgerHistory,
  };
}

/**
 * Record collection of a pending (or new/top-up) security deposit.
 * Allowed for OWNER and WARDEN (Warden collections are strictly tagged receivedBy: WARDEN).
 */
export async function collectTenantDeposit({ actor, tenantId, data, request = null }) {
  if (!["OWNER", "WARDEN"].includes(actor.role)) {
    throw new AppError("Only Owner or Warden can record security deposits.", 403, "FORBIDDEN");
  }
  if (!mongoose.isValidObjectId(tenantId)) {
    throw new AppError("Invalid tenant ID.", 400, "INVALID_ID");
  }

  const tenant = await User.findOne({ _id: tenantId, role: "TENANT", isDeleted: { $ne: true } });
  if (!tenant) throw new AppError("Tenant not found.", 404, "NOT_FOUND");
  assertCanAccessBuilding(actor, tenant.currentBuildingId);

  const amountPaise = rupeesToPaise(data.amountRupees);
  if (amountPaise <= 0) {
    throw new AppError("Deposit amount must be greater than ₹0.", 400, "INVALID_AMOUNT");
  }

  const receivedBy = actor.role === "WARDEN" ? "WARDEN" : data.receivedBy || "OWNER";
  const paymentMode = data.paymentMode || "UPI";
  const paymentRef = String(data.paymentRef || "").trim();
  const collectedAt = data.collectedDate ? parseIstDateString(data.collectedDate) : new Date();
  const billingMonth = getIstCalendarParts(collectedAt).monthKey;

  await createLedgerEntry({
    type: "DEPOSIT_RECEIPT",
    amount: amountPaise,
    direction: "CREDIT",
    accountBucket: "SECURITY_DEPOSIT",
    tenantId: tenant._id,
    buildingId: tenant.currentBuildingId || null,
    billingMonth,
    createdBy: actor._id,
    verifiedBy: actor._id,
    occurredAt: collectedAt,
    description: `Security deposit received (${paymentMode}, by ${receivedBy})${paymentRef ? ` Ref: ${paymentRef}` : ""}${data.note ? ` — ${data.note}` : ""} for ${tenant.name}`,
  });

  // Compute new reconciled held total from ledger
  const { map } = await aggregateDepositLedgerByTenant([tenant._id]);
  const updatedNetHeld = map.get(String(tenant._id))?.netHeld || amountPaise;

  tenant.securityDeposit = Math.max(Number(tenant.securityDeposit || 0), updatedNetHeld);
  tenant.depositStatus = "HELD";
  tenant.depositCollectedAt = tenant.depositCollectedAt || collectedAt;
  tenant.depositPaymentMode = paymentMode;
  tenant.depositPaymentRef = paymentRef || tenant.depositPaymentRef || "";
  tenant.depositReceivedBy = receivedBy;
  if (data.terms !== undefined && String(data.terms).trim()) {
    tenant.depositTerms = String(data.terms).trim();
  }
  await tenant.save();

  await TenantStay.updateOne(
    { tenantId: tenant._id, status: "ACTIVE" },
    {
      $set: {
        securityDeposit: tenant.securityDeposit,
        depositStatus: "HELD",
        depositTerms: tenant.depositTerms,
      },
    }
  );

  await recordAuditLog({
    actor,
    action: "DEPOSIT_COLLECTED",
    entityType: "User",
    entityId: tenant._id,
    summary: `Collected ${formatINR(amountPaise)} security deposit (${paymentMode}, by ${receivedBy}) from ${tenant.name}`,
    metadata: { amountPaise, paymentMode, receivedBy, paymentRef },
    request,
  });

  return { tenant, amountPaise, netHeldPaise: updatedNetHeld };
}

/**
 * Mark a REFUND_PENDING checkout deposit refund as PAID.
 * Strictly Owner-only!
 */
export async function refundTenantDeposit({ actor, tenantId, data, request = null }) {
  if (actor.role !== "OWNER") {
    throw new AppError("Only the Property Owner can mark deposit refunds as paid.", 403, "FORBIDDEN");
  }
  if (!mongoose.isValidObjectId(tenantId)) {
    throw new AppError("Invalid tenant ID.", 400, "INVALID_ID");
  }

  const tenant = await User.findOne({ _id: tenantId, role: "TENANT" });
  if (!tenant) throw new AppError("Tenant not found.", 404, "NOT_FOUND");
  if (tenant.depositStatus !== "REFUND_PENDING") {
    throw new AppError(
      "This tenant does not have a pending deposit refund awaiting payout.",
      409,
      "NO_PENDING_REFUND"
    );
  }

  const stay = await TenantStay.findOne({
    tenantId: tenant._id,
    status: "CHECKED_OUT",
  }).sort({ checkOutDate: -1 });

  const cs = stay?.checkoutSettlement;
  const amountPaise = Number(cs?.netRefund || 0);
  if (amountPaise <= 0) {
    throw new AppError("No positive net refund amount found on checkout settlement.", 400, "INVALID_REFUND");
  }

  // Atomically flip REFUND_PENDING -> REFUNDED before emitting ledger debit to prevent double payout
  const claimed = await User.findOneAndUpdate(
    { _id: tenant._id, depositStatus: "REFUND_PENDING" },
    { $set: { depositStatus: "REFUNDED" } },
    { new: true }
  );
  if (!claimed) {
    throw new AppError("Refund payout was already processed concurrently.", 409, "ALREADY_REFUNDED");
  }

  const paidAt = data.refundDate ? parseIstDateString(data.refundDate) : new Date();
  const billingMonth = getIstCalendarParts(paidAt).monthKey;
  const refundMode = data.refundMode || "UPI";
  const refundUtr = String(data.refundUtr || "").trim();

  await createLedgerEntry({
    type: "DEPOSIT_REFUND",
    amount: amountPaise,
    direction: "DEBIT",
    accountBucket: "SECURITY_DEPOSIT",
    tenantId: tenant._id,
    buildingId: tenant.currentBuildingId || stay?.buildingId || null,
    billingMonth,
    createdBy: actor._id,
    verifiedBy: actor._id,
    occurredAt: paidAt,
    description: `Deposit refund paid (${refundMode})${refundUtr ? ` Ref/UTR: ${refundUtr}` : ""} to ${tenant.name} (${cs.receiptNumber || "CHECKOUT"})${data.notes ? ` — ${data.notes}` : ""}`,
  });

  if (stay) {
    stay.depositStatus = "REFUNDED";
    stay.checkoutSettlement.refundStatus = "PAID";
    stay.checkoutSettlement.refundMode = refundMode;
    stay.checkoutSettlement.refundUtr = refundUtr || stay.checkoutSettlement.refundUtr || "";
    stay.checkoutSettlement.refundPaidAt = paidAt;
    if (data.notes) {
      stay.checkoutSettlement.notes = [stay.checkoutSettlement.notes, data.notes]
        .filter(Boolean)
        .join(" | ");
    }
    await stay.save();
  }

  await recordAuditLog({
    actor,
    action: "DEPOSIT_REFUND_PAID",
    entityType: "User",
    entityId: tenant._id,
    summary: `Paid ${formatINR(amountPaise)} deposit refund (${refundMode}) to ${tenant.name}`,
    metadata: { amountPaise, refundMode, refundUtr },
    request,
  });

  return { tenant: claimed, amountPaise, refundMode, refundUtr, paidAt };
}
