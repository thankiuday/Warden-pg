import crypto from "crypto";
import { LedgerEntry, PaymentClaim, Subscription, TenantStay, User } from "../models/index.js";
import { getIstCalendarParts } from "./ist.js";
import { assertIntegerPaise } from "./money.js";
import { AppError } from "./apiResponse.js";
import { buildClaimScopeFilter } from "./rbac.js";

export function generateTxRef(prefix = "TXN") {
  const p = getIstCalendarParts(new Date());
  const datePart = p.dateKey.replace(/-/g, "");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

export async function createLedgerEntry(
  {
    type,
    amount,
    direction,
    accountBucket = "GENERAL",
    tenantId = null,
    staffId = null,
    claimId = null,
    expenseId = null,
    subscriptionId = null,
    settlementId = null,
    billingMonth = "",
    createdBy,
    verifiedBy = null,
    occurredAt = new Date(),
    description,
    reversalOfEntryId = null,
  },
  session = null
) {
  assertIntegerPaise(amount, "Ledger amount");
  if (amount < 0) {
    throw new AppError("Ledger entry amount cannot be negative.", 400, "INVALID_LEDGER_AMOUNT");
  }

  const doc = {
    txRef: generateTxRef("TXN"),
    type,
    amount,
    direction,
    accountBucket,
    tenantId,
    staffId,
    claimId,
    expenseId,
    subscriptionId,
    settlementId,
    billingMonth,
    createdBy,
    verifiedBy,
    occurredAt,
    description,
    reversalOfEntryId,
  };

  if (session) {
    const [created] = await LedgerEntry.create([doc], { session });
    return created;
  }
  return LedgerEntry.create(doc);
}

/**
 * Create an offsetting REVERSAL entry without mutating the original ledger entry.
 */
export async function reverseLedgerEntry({ originalEntryId, actorId, reason }, session = null) {
  const original = await LedgerEntry.findById(originalEntryId).session(session || null);
  if (!original) {
    throw new AppError("Original ledger entry not found.", 404, "NOT_FOUND");
  }

  const existingReversal = await LedgerEntry.findOne({ reversalOfEntryId: original._id }).session(
    session || null
  );
  if (existingReversal) {
    throw new AppError("This ledger entry has already been reversed.", 409, "ALREADY_REVERSED");
  }

  const oppositeDirection = original.direction === "CREDIT" ? "DEBIT" : "CREDIT";

  return createLedgerEntry(
    {
      type: "REVERSAL",
      amount: original.amount,
      direction: oppositeDirection,
      accountBucket: original.accountBucket,
      tenantId: original.tenantId,
      staffId: original.staffId,
      subscriptionId: original.subscriptionId,
      billingMonth: original.billingMonth,
      createdBy: actorId,
      verifiedBy: actorId,
      description: `Reversal of ${original.txRef}: ${reason || "Adjustment"}`,
      reversalOfEntryId: original._id,
    },
    session
  );
}

/**
 * Build a complete transparent financial statement for a tenant.
 */
export async function buildTenantStatement(tenantId, actor = null) {
  const claimFilter = {
    tenantId,
    ...(actor ? buildClaimScopeFilter(actor) : {}),
  };

  const [tenant, subscriptions, claims, ledgerEntries, stays] = await Promise.all([
    User.findById(tenantId).lean(),
    Subscription.find({ tenantId }).sort({ cycleStart: 1 }).lean(),
    PaymentClaim.find(claimFilter).sort({ createdAt: -1 }).lean(),
    LedgerEntry.find({ tenantId }).sort({ occurredAt: 1, createdAt: 1 }).lean(),
    TenantStay.find({ tenantId }).sort({ checkInDate: -1 }).lean(),
  ]);

  if (!tenant) {
    throw new AppError("Tenant not found.", 404, "NOT_FOUND");
  }

  let totalRentCharged = 0;
  let totalElectricityCharged = 0;
  let totalAdjustments = 0;
  let totalPaidOnSubscriptions = 0;

  for (const sub of subscriptions) {
    totalRentCharged += Number(sub.baseRent || 0);
    totalElectricityCharged += Number(sub.electricityShare || 0);
    totalAdjustments += Number(sub.adjustments || 0);
    totalPaidOnSubscriptions += Number(sub.paidAmount || 0);
  }

  const totalBilled = subscriptions.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
  const outstandingBalance = subscriptions.reduce(
    (sum, s) => sum + Math.max(0, Number(s.totalAmount || 0) - Number(s.paidAmount || 0)),
    0
  );

  const depositsCollected = ledgerEntries
    .filter(
      (e) =>
        e.accountBucket === "SECURITY_DEPOSIT" &&
        e.type === "DEPOSIT_RECEIPT" &&
        e.direction === "CREDIT"
    )
    .reduce((sum, e) => sum + e.amount, 0);

  const depositsRefunded = ledgerEntries
    .filter(
      (e) =>
        e.accountBucket === "SECURITY_DEPOSIT" &&
        e.type === "DEPOSIT_REFUND" &&
        e.direction === "DEBIT"
    )
    .reduce((sum, e) => sum + e.amount, 0);

  const depositsRetained = ledgerEntries
    .filter(
      (e) =>
        e.accountBucket === "SECURITY_DEPOSIT" &&
        e.type === "ADJUSTMENT" &&
        e.direction === "DEBIT"
    )
    .reduce((sum, e) => sum + e.amount, 0);

  const latestStay = stays?.[0] || null;
  const checkoutSettlement = latestStay?.checkoutSettlement || null;
  const refundPendingAmount =
    tenant.depositStatus === "REFUND_PENDING" && checkoutSettlement?.netRefund > 0
      ? Number(checkoutSettlement.netRefund)
      : 0;

  const netDepositBalance = Math.max(0, depositsCollected - depositsRefunded - depositsRetained);
  const resolvedDepositStatus =
    tenant.depositStatus && tenant.depositStatus !== "NOT_APPLICABLE"
      ? tenant.depositStatus
      : netDepositBalance > 0
        ? "HELD"
        : Number(tenant.securityDeposit || 0) > 0 && depositsCollected === 0
          ? "PENDING_COLLECTION"
          : "NOT_APPLICABLE";

  const pendingClaims = claims.filter((c) => c.status === "PENDING");
  const pendingClaimsAmount = pendingClaims.reduce((sum, c) => sum + Number(c.amountPaid || 0), 0);

  const approvedClaims = claims.filter((c) => c.status === "APPROVED");
  const approvedPaymentsAmount = approvedClaims.reduce(
    (sum, c) => sum + Number(c.amountPaid || 0),
    0
  );

  return {
    tenant: {
      _id: String(tenant._id),
      name: tenant.name,
      phone: tenant.phone,
      roomNumber: tenant.roomNumber,
      bedNumber: tenant.bedNumber,
      joiningDate: tenant.joiningDate,
      checkoutDate: tenant.checkoutDate,
      status: tenant.status,
      monthlyRent: tenant.monthlyRent,
      securityDeposit: tenant.securityDeposit,
      depositStatus: resolvedDepositStatus,
      depositTerms: tenant.depositTerms || "",
      depositCollectedAt: tenant.depositCollectedAt || null,
      depositPaymentMode: tenant.depositPaymentMode || "",
      depositPaymentRef: tenant.depositPaymentRef || "",
      depositReceivedBy: tenant.depositReceivedBy || "",
    },
    summary: {
      openingBalance: 0,
      totalRentCharged,
      totalElectricityCharged,
      totalAdjustments,
      totalBilled,
      approvedPaymentsAmount,
      totalPaidOnSubscriptions,
      pendingClaimsCount: pendingClaims.length,
      pendingClaimsAmount,
      outstandingBalance,
      depositsHeld: depositsCollected,
      depositsCollected,
      depositsRefunded,
      depositsRetained,
      refundPendingAmount,
      netDepositBalance,
      depositStatus: resolvedDepositStatus,
      checkoutSettlement,
    },
    subscriptions,
    claims,
    ledgerEntries,
    stays,
  };
}
