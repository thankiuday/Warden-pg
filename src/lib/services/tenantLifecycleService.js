import {
  Building,
  LedgerEntry,
  MeterReading,
  RoomBed,
  Session,
  Subscription,
  TenantStay,
  User,
} from "../../models/index.js";
import { AppError } from "../apiResponse.js";
import { encryptSensitive, hashSecret, maskKycNumber } from "../auth.js";
import {
  calculateInitialBillingCycle,
  calculateRoomShiftRentDifference,
  evaluateSubscriptionStatus,
  getOutstandingPaise,
} from "../billing.js";
import { getIstCalendarParts, parseIstDateString } from "../ist.js";
import { createLedgerEntry, generateTxRef } from "../ledger.js";
import { formatINR, rupeesToPaise } from "../money.js";
import { recordAuditLog } from "../audit.js";
import { enqueueEmailOutbox } from "../mailer.js";
import { getEnv } from "../env.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter } from "../rbac.js";
import { getOrCreatePgSettings } from "./settingsService.js";
import { notifyUser } from "./notificationService.js";
import {
  calculateCheckoutSettlement,
  computeOpenAcBillDues,
  splitOpenSubscriptionDues,
} from "../checkoutCalc.js";
import { computeAcReadingPaymentStatus } from "./acElectricityService.js";

export { calculateCheckoutSettlement };

/**
 * Atomically reserve a VACANT bed for a prospective tenant.
 */
export async function reserveBed({
  actor,
  bedId,
  reservedForName,
  reservedForPhone,
  advanceAmountRupees = 0,
  expectedCheckInDate,
  reservationNotes = "",
  request = null,
}) {
  const checkInUtc = parseIstDateString(expectedCheckInDate);
  const advancePaise = rupeesToPaise(advanceAmountRupees);
  // Default reservation expiry: 2 days after expected check-in EOD
  const reservationExpiresAt = new Date(checkInUtc.getTime() + 3 * 24 * 60 * 60 * 1000);

  const preBed = await RoomBed.findById(bedId).select("buildingId status currentTenantId").lean();
  if (!preBed) {
    throw new AppError("Bed not found.", 404, "NOT_FOUND");
  }
  assertCanAccessBuilding(actor, preBed.buildingId);

  const bed = await RoomBed.findOneAndUpdate(
    { _id: bedId, status: "VACANT", currentTenantId: null },
    {
      $set: {
        status: "RESERVED",
        reservedForName,
        reservedForPhone,
        reservedAdvanceAmount: advancePaise,
        reservedAt: new Date(),
        expectedCheckInDate: checkInUtc,
        reservationExpiresAt,
        reservationNotes,
      },
    },
    { new: true }
  );

  if (!bed) {
    throw new AppError(
      "This bed is no longer vacant or is already reserved/occupied.",
      409,
      "BED_CONFLICT"
    );
  }

  if (advancePaise > 0) {
    await createLedgerEntry({
      type: "ADVANCE_RECEIPT",
      amount: advancePaise,
      direction: "CREDIT",
      accountBucket: "SECURITY_DEPOSIT",
      buildingId: bed.buildingId || null,
      billingMonth: getIstCalendarParts(new Date()).monthKey,
      createdBy: actor._id,
      verifiedBy: actor._id,
      description: `Bed reservation advance for ${reservedForName} (${reservedForPhone}) - Room ${bed.roomNumber} Bed ${bed.bedNumber}`,
    });
  }

  await recordAuditLog({
    actor,
    action: "BED_RESERVED",
    entityType: "RoomBed",
    entityId: bed._id,
    summary: `Reserved Room ${bed.roomNumber} Bed ${bed.bedNumber} for ${reservedForName}`,
    metadata: { advancePaise, expectedCheckInDate },
    request,
  });

  return bed;
}

/**
 * Cancel or expire a bed reservation atomically.
 */
export async function cancelBedReservation({ actor, bedId, reason = "Cancelled", request = null }) {
  const preBed = await RoomBed.findById(bedId).select("buildingId status").lean();
  if (!preBed) {
    throw new AppError("Reservation not found or bed is not reserved.", 404, "NOT_FOUND");
  }
  assertCanAccessBuilding(actor, preBed.buildingId);

  const bed = await RoomBed.findOneAndUpdate(
    { _id: bedId, status: "RESERVED", currentTenantId: null },
    {
      $set: {
        status: "VACANT",
        reservedForName: "",
        reservedForPhone: "",
        reservedAdvanceAmount: 0,
        reservedAt: null,
        expectedCheckInDate: null,
        reservationExpiresAt: null,
        reservationNotes: "",
      },
    },
    { new: true }
  );

  if (!bed) {
    throw new AppError("Reservation not found or bed is not reserved.", 404, "NOT_FOUND");
  }

  await recordAuditLog({
    actor,
    action: "RESERVATION_CANCELLED",
    entityType: "RoomBed",
    entityId: bed._id,
    summary: `Cancelled reservation on Room ${bed.roomNumber} Bed ${bed.bedNumber}: ${reason}`,
    request,
  });

  return bed;
}

/**
 * Complete tenant onboarding:
 * 1. Atomically allocate VACANT or RESERVED bed.
 * 2. Create User account with hashed 4-digit PIN & encrypted KYC ID.
 * 3. Create initial TenantStay.
 * 4. Generate initial pro-rata or full Subscription.
 * 5. Record security deposit & advance adjustment in immutable Ledger.
 */
export async function onboardTenant({ actor, data, kycFileMeta = null, request = null }) {
  const settings = await getOrCreatePgSettings();
  const existingPhone = await User.findOne({ phone: data.phone }).lean();
  if (existingPhone) {
    if (existingPhone.isDeleted) {
      throw new AppError(
        "This mobile number belongs to an account in Deleted Accounts. Recover or permanently delete it first.",
        409,
        "DUPLICATE_PHONE_DELETED"
      );
    }
    throw new AppError("A user with this mobile number already exists.", 409, "DUPLICATE_PHONE");
  }

  const joiningDateUtc = parseIstDateString(data.joiningDate);
  const monthlyRentPaise = rupeesToPaise(data.monthlyRentRupees);
  // Tenant-specific deposit decision: global PG setting is only a UI default, never a hard block.
  const wantsDeposit =
    data.collectDeposit === undefined
      ? Number(data.securityDepositRupees || 0) > 0
      : Boolean(data.collectDeposit);
  const securityDepositPaise = wantsDeposit ? rupeesToPaise(data.securityDepositRupees) : 0;
  const depositCollectedNow = securityDepositPaise > 0 ? data.depositCollectedNow !== false : false;
  const depositPaymentMode = depositCollectedNow ? data.depositPaymentMode || "UPI" : "";
  const depositReceivedBy = depositCollectedNow
    ? actor.role === "WARDEN"
      ? "WARDEN"
      : data.depositReceivedBy || "OWNER"
    : "";
  const depositPaymentRef = depositCollectedNow ? String(data.depositPaymentRef || "").trim() : "";
  const depositTerms = wantsDeposit ? String(data.depositTerms || "").trim() : "";
  const depositStatus =
    securityDepositPaise <= 0
      ? "NOT_APPLICABLE"
      : depositCollectedNow
        ? "HELD"
        : "PENDING_COLLECTION";
  let advanceAdjustedPaise = rupeesToPaise(data.advanceAdjustedRupees || 0);

  const preBed = await RoomBed.findById(data.bedId)
    .select("buildingId status currentTenantId reservedAdvanceAmount")
    .lean();
  if (!preBed) {
    throw new AppError("Selected bed not found.", 404, "NOT_FOUND");
  }
  assertCanAccessBuilding(actor, preBed.buildingId);

  if (preBed.status !== "RESERVED" && advanceAdjustedPaise > 0) {
    throw new AppError(
      "Advance adjustment is only allowed when onboarding onto a reserved bed.",
      400,
      "INVALID_ADVANCE_ADJUSTMENT"
    );
  }
  if (
    preBed.status === "RESERVED" &&
    advanceAdjustedPaise > Number(preBed.reservedAdvanceAmount || 0)
  ) {
    throw new AppError(
      `Advance adjustment (${formatINR(advanceAdjustedPaise)}) cannot exceed the reservation advance (${formatINR(preBed.reservedAdvanceAmount || 0)}).`,
      400,
      "INVALID_ADVANCE_ADJUSTMENT"
    );
  }

  if (
    actor.role === "WARDEN" &&
    (data.initialPaymentStatus === "PAID" || data.initialPaymentStatus === "PARTIAL") &&
    data.initialPaymentReceivedBy !== "WARDEN"
  ) {
    throw new AppError(
      "Wardens can only mark initial rent as received by Warden. Payments to Owner require Owner verification.",
      403,
      "FORBIDDEN_OWNER_CLAIM"
    );
  }

  // Step 1: Atomically lock bed before creating user
  const bed = await RoomBed.findOneAndUpdate(
    {
      _id: data.bedId,
      status: { $in: ["VACANT", "RESERVED"] },
      currentTenantId: null,
    },
    {
      $set: {
        status: "OCCUPIED",
      },
    },
    { new: true }
  );

  if (!bed) {
    throw new AppError(
      "Selected bed is not available for allocation.",
      409,
      "BED_CONFLICT"
    );
  }

  let createdUser = null;
  let createdStay = null;
  let createdSub = null;

  try {
    const pinHash = hashSecret(data.pin);
    const kycIdEncrypted = data.kycIdNumber ? encryptSensitive(data.kycIdNumber) : "";
    const kycIdMasked = data.kycIdNumber ? maskKycNumber(data.kycIdNumber) : "";

    const parentBuilding = bed.buildingId
      ? await Building.findById(bed.buildingId).select("name").lean()
      : null;
    const buildingName = parentBuilding?.name || "";

    createdUser = await User.create({
      name: data.name,
      phone: data.phone,
      email: data.email || "",
      pinHash,
      role: "TENANT",
      status: "ACTIVE",
      occupation: data.occupation || "",
      guardianName: data.guardianName,
      guardianPhone: data.guardianPhone,
      permanentAddress: data.permanentAddress,
      kycIdEncrypted,
      kycIdMasked,
      kycLocalPath: kycFileMeta?.relativePath || "",
      kycCloudinaryUrl: kycFileMeta?.cloudinaryUrl || "",
      kycCloudinaryPublicId: kycFileMeta?.cloudinaryPublicId || "",
      policeVerificationStatus: data.policeVerificationStatus || "PENDING",
      currentBuildingId: bed.buildingId || null,
      buildingName,
      currentRoomId: bed.roomId || null,
      roomNumber: bed.roomNumber,
      bedNumber: bed.bedNumber,
      currentBedId: bed._id,
      joiningDate: joiningDateUtc,
      monthlyRent: monthlyRentPaise,
      securityDeposit: securityDepositPaise,
      depositStatus,
      depositTerms,
      depositCollectedAt: depositCollectedNow ? joiningDateUtc : null,
      depositPaymentMode,
      depositPaymentRef,
      depositReceivedBy,
      billingCycleType: data.billingCycleType || settings.defaultBillingCycleType,
    });

    if (kycFileMeta) {
      createdUser.kycDocUrl = `/api/files/kyc/${createdUser._id}`;
      await createdUser.save();
    }

    // Link bed to tenant & clear reservation metadata
    await RoomBed.updateOne(
      { _id: bed._id },
      {
        $set: {
          currentTenantId: createdUser._id,
          reservedForName: "",
          reservedForPhone: "",
          reservedAdvanceAmount: 0,
          reservedAt: null,
          expectedCheckInDate: null,
          reservationExpiresAt: null,
          reservationNotes: "",
        },
      }
    );

    createdStay = await TenantStay.create({
      tenantId: createdUser._id,
      buildingId: bed.buildingId || null,
      buildingName,
      roomId: bed.roomId || null,
      roomBedId: bed._id,
      floor: bed.floor,
      roomNumber: bed.roomNumber,
      bedNumber: bed.bedNumber,
      checkInDate: joiningDateUtc,
      status: "ACTIVE",
      monthlyRent: monthlyRentPaise,
      securityDeposit: securityDepositPaise,
      depositStatus,
      depositTerms,
      billingCycleType: createdUser.billingCycleType,
    });

    const cycle = calculateInitialBillingCycle({
      joiningDate: joiningDateUtc,
      monthlyRentPaise,
      billingCycleType: createdUser.billingCycleType,
      fixedBillingDay: settings.fixedBillingDay,
      graceDays: Number(settings.paymentGraceDays ?? 5),
    });

    const adjustments = advanceAdjustedPaise > 0 ? -advanceAdjustedPaise : 0;
    const totalAmount = Math.max(0, cycle.baseRent + adjustments);

    createdSub = await Subscription.create({
      tenantId: createdUser._id,
      stayId: createdStay._id,
      buildingId: bed.buildingId || null,
      buildingName,
      roomId: bed.roomId || null,
      roomNumber: bed.roomNumber,
      bedNumber: bed.bedNumber,
      billingMonth: cycle.billingMonth,
      cycleStart: cycle.cycleStart,
      cycleEnd: cycle.cycleEnd,
      dueDate: cycle.dueDate,
      baseRent: cycle.baseRent,
      proRataDays: cycle.proRataDays,
      totalCycleDays: cycle.totalCycleDays,
      isProRata: cycle.isProRata,
      proRataBreakdown: cycle.proRataBreakdown,
      adjustments,
      totalAmount,
      paidAmount: 0,
      status: totalAmount === 0 ? "CLOSED" : "ACTIVE",
    });

    // Re-evaluate immediate OVERDUE/EXPIRING_SOON if backdated joining date
    const evalRes = evaluateSubscriptionStatus(
      createdSub,
      new Date(),
      settings.reminderDaysBeforeDue
    );
    if (evalRes.status !== createdSub.status) {
      createdSub.status = evalRes.status;
      await createdSub.save();
    }

    if (securityDepositPaise > 0 && depositCollectedNow) {
      await createLedgerEntry({
        type: "DEPOSIT_RECEIPT",
        amount: securityDepositPaise,
        direction: "CREDIT",
        accountBucket: "SECURITY_DEPOSIT",
        tenantId: createdUser._id,
        buildingId: bed.buildingId || null,
        billingMonth: cycle.billingMonth,
        createdBy: actor._id,
        verifiedBy: actor._id,
        occurredAt: joiningDateUtc,
        description: `Security deposit received (${depositPaymentMode}, by ${depositReceivedBy})${depositPaymentRef ? ` Ref: ${depositPaymentRef}` : ""} for ${createdUser.name} (Room ${bed.roomNumber} Bed ${bed.bedNumber})`,
      });
    }

    if (advanceAdjustedPaise > 0) {
      await createLedgerEntry({
        type: "ADVANCE_ADJUSTMENT",
        amount: advanceAdjustedPaise,
        direction: "DEBIT",
        accountBucket: "SECURITY_DEPOSIT",
        tenantId: createdUser._id,
        buildingId: bed.buildingId || null,
        subscriptionId: createdSub._id,
        billingMonth: cycle.billingMonth,
        createdBy: actor._id,
        verifiedBy: actor._id,
        description: `Reservation advance adjusted against initial rent for ${createdUser.name}`,
      });
    }

    // Record initial rent payment if Owner/Warden marked it PAID or PARTIAL during onboarding
    const initialPaymentStatus = data.initialPaymentStatus || "UNPAID";
    let initialPaidPaise = 0;
    if (totalAmount > 0 && (initialPaymentStatus === "PAID" || initialPaymentStatus === "PARTIAL")) {
      if (initialPaymentStatus === "PAID") {
        initialPaidPaise = totalAmount;
      } else {
        const rawAmt = Number(data.initialPaymentAmountRupees || 0);
        initialPaidPaise = Math.min(totalAmount, Math.max(0, rupeesToPaise(rawAmt)));
      }

      if (initialPaidPaise > 0) {
        createdSub.paidAmount = initialPaidPaise;
        const afterEval = evaluateSubscriptionStatus(
          createdSub,
          new Date(),
          settings.reminderDaysBeforeDue
        );
        createdSub.totalAmount = afterEval.totalAmount;
        createdSub.status = afterEval.status;
        await createdSub.save();

        const mode = data.initialPaymentMode === "CASH" ? "CASH" : "UPI";
        const receivedBy = data.initialPaymentReceivedBy === "WARDEN" ? "WARDEN" : "OWNER";
        // Only money actually received by Warden enters WARDEN_CASH; Owner cash/UPI enters OWNER_UPI.
        const accountBucket = receivedBy === "WARDEN" ? "WARDEN_CASH" : "OWNER_UPI";
        const utrNote = data.initialPaymentUtr ? ` · UTR: ${data.initialPaymentUtr}` : "";
        let attributedStaffId = null;
        if (receivedBy === "WARDEN") {
          if (actor.role === "WARDEN") {
            attributedStaffId = actor._id;
          } else {
            const wQuery = { role: "WARDEN", status: "ACTIVE", isDeleted: { $ne: true } };
            const matchedWarden =
              (bed.buildingId
                ? await User.findOne({ ...wQuery, assignedBuildingIds: bed.buildingId }).select("_id").lean()
                : null) ||
              (await User.findOne(wQuery).select("_id").lean());
            attributedStaffId = matchedWarden?._id || actor._id;
          }
        }

        await createLedgerEntry({
          type: "RENT_COLLECTION",
          amount: initialPaidPaise,
          direction: "CREDIT",
          accountBucket,
          tenantId: createdUser._id,
          buildingId: bed.buildingId || null,
          staffId: attributedStaffId,
          subscriptionId: createdSub._id,
          billingMonth: cycle.billingMonth,
          createdBy: actor._id,
          verifiedBy: actor._id,
          description: `Initial rent received during onboarding (${mode}, ${receivedBy}${utrNote}) for ${createdUser.name}`,
        });
      }
    }

    const remainingInitialDue = Math.max(0, totalAmount - initialPaidPaise);

    await notifyUser({
      userId: createdUser._id,
      title: `Welcome to ${settings.pgName}`,
      message:
        remainingInitialDue > 0
          ? `Room ${bed.roomNumber}, Bed ${bed.bedNumber} is active. Rent due: ${formatINR(remainingInitialDue)}. Please pay in Payments.`
          : `Room ${bed.roomNumber}, Bed ${bed.bedNumber} is active. First month rent is paid — thank you!`,
      category: "ROOM",
      relatedEntityType: "Subscription",
      relatedEntityId: createdSub._id,
      actionUrl: "/tenant/payments",
    });

    if (createdUser.email && settings.emailNotificationsEnabled) {
      await enqueueEmailOutbox({
        recipientUserId: createdUser._id,
        recipientEmail: createdUser.email,
        template: "WELCOME_TENANT",
        subject: `Welcome to ${settings.pgName} — Room ${bed.roomNumber}`,
        payload: {
          pgName: settings.pgName,
          tenantName: createdUser.name,
          roomNumber: bed.roomNumber,
          bedNumber: bed.bedNumber,
          rentFormatted: formatINR(monthlyRentPaise),
          initialDueFormatted: formatINR(remainingInitialDue),
          appUrl: getEnv().appUrl,
        },
        relatedEntityType: "User",
        relatedEntityId: createdUser._id,
        idempotencyKey: `welcome:${createdUser._id}`,
      });
    }

    await recordAuditLog({
      actor,
      action: "TENANT_ONBOARDED",
      entityType: "User",
      entityId: createdUser._id,
      summary: `Onboarded ${createdUser.name} into Room ${bed.roomNumber} Bed ${bed.bedNumber}`,
      metadata: {
        monthlyRentPaise,
        securityDepositPaise,
        billingCycleType: createdUser.billingCycleType,
      },
      request,
    });

    return { tenant: createdUser, stay: createdStay, subscription: createdSub, bed };
  } catch (err) {
    // Compensating rollback of bed lock & partial records if onboarding fails midway
    if (createdSub?._id) await Subscription.deleteOne({ _id: createdSub._id }).catch(() => {});
    if (createdStay?._id) await TenantStay.deleteOne({ _id: createdStay._id }).catch(() => {});
    if (createdUser?._id) await User.deleteOne({ _id: createdUser._id }).catch(() => {});
    await RoomBed.updateOne(
      { _id: bed._id },
      {
        $set: {
          status: bed.reservedForName ? "RESERVED" : "VACANT",
          currentTenantId: null,
        },
      }
    ).catch(() => {});
    throw err;
  }
}

/**
 * Shift an active tenant to another VACANT bed while preserving stay/payment/ticket history.
 */
export async function shiftTenantRoom({
  actor,
  tenantId,
  targetBedId,
  effectiveDate,
  newMonthlyRentRupees = undefined,
  reason = "Room shift",
  request = null,
}) {
  const tenant = await User.findById(tenantId);
  if (!tenant || tenant.role !== "TENANT" || tenant.status !== "ACTIVE") {
    throw new AppError("Active tenant not found.", 404, "NOT_FOUND");
  }
  assertCanAccessBuilding(actor, tenant.currentBuildingId);

  if (String(tenant.currentBedId) === String(targetBedId)) {
    throw new AppError("Tenant is already assigned to this bed.", 400, "SAME_BED");
  }

  const effDateUtc = parseIstDateString(effectiveDate);
  const oldBedId = tenant.currentBedId;
  const oldRoom = tenant.roomNumber;
  const oldBed = tenant.bedNumber;

  const preTargetBed = await RoomBed.findById(targetBedId).select("buildingId status currentTenantId").lean();
  if (!preTargetBed) {
    throw new AppError("Destination bed not found.", 404, "NOT_FOUND");
  }
  assertCanAccessBuilding(actor, preTargetBed.buildingId);

  if (
    actor.role !== "OWNER" &&
    newMonthlyRentRupees !== undefined &&
    newMonthlyRentRupees !== null &&
    newMonthlyRentRupees !== ""
  ) {
    throw new AppError("Only the Owner can override monthly rent during room shift.", 403, "FORBIDDEN");
  }

  // Atomically lock destination bed
  const targetBed = await RoomBed.findOneAndUpdate(
    { _id: targetBedId, status: "VACANT", currentTenantId: null },
    { $set: { status: "OCCUPIED" } },
    { new: true }
  );

  if (!targetBed) {
    throw new AppError("Destination bed is not vacant.", 409, "BED_CONFLICT");
  }

  // Keep tenant's existing negotiated rent unless Owner explicitly enters a new rent on shift
  const newMonthlyRentPaise =
    newMonthlyRentRupees !== undefined && newMonthlyRentRupees !== null && newMonthlyRentRupees !== ""
      ? rupeesToPaise(newMonthlyRentRupees)
      : tenant.monthlyRent || targetBed.baseRent;

  let releasedOldBed = false;
  try {
    // Release old bed first so unique currentTenantId partial index permits setting on targetBed
    if (oldBedId) {
      await RoomBed.updateOne(
        { _id: oldBedId, currentTenantId: tenant._id },
        { $set: { status: "VACANT", currentTenantId: null } }
      );
      releasedOldBed = true;
    }

    await RoomBed.updateOne(
      { _id: targetBed._id },
      { $set: { currentTenantId: tenant._id } }
    );

    // Close active stay
    await TenantStay.updateMany(
      { tenantId: tenant._id, status: "ACTIVE" },
      {
        $set: {
          status: "TRANSFERRED",
          checkOutDate: effDateUtc,
          transferReason: reason,
        },
      }
    );

    const destBuilding = targetBed.buildingId
      ? await Building.findById(targetBed.buildingId).select("name").lean()
      : null;
    const destBuildingName = destBuilding?.name || "";

    const newStay = await TenantStay.create({
      tenantId: tenant._id,
      buildingId: targetBed.buildingId || null,
      buildingName: destBuildingName,
      roomId: targetBed.roomId || null,
      roomBedId: targetBed._id,
      floor: targetBed.floor,
      roomNumber: targetBed.roomNumber,
      bedNumber: targetBed.bedNumber,
      checkInDate: effDateUtc,
      status: "ACTIVE",
      monthlyRent: newMonthlyRentPaise,
      securityDeposit: tenant.securityDeposit,
      billingCycleType: tenant.billingCycleType,
    });

    const oldRent = tenant.monthlyRent;
    tenant.currentBuildingId = targetBed.buildingId || null;
    tenant.buildingName = destBuildingName;
    tenant.currentRoomId = targetBed.roomId || null;
    tenant.roomNumber = targetBed.roomNumber;
    tenant.bedNumber = targetBed.bedNumber;
    tenant.currentBedId = targetBed._id;
    tenant.monthlyRent = newMonthlyRentPaise;
    await tenant.save();

    // Adjust current open subscription if rent changed mid-cycle
    let rentDiffPaise = 0;
    const openSub = await Subscription.findOne({
      tenantId: tenant._id,
      status: { $ne: "CLOSED" },
    }).sort({ cycleStart: -1 });

    if (openSub && oldRent !== newMonthlyRentPaise) {
      rentDiffPaise = calculateRoomShiftRentDifference({
        oldMonthlyRentPaise: oldRent,
        newMonthlyRentPaise,
        effectiveDate: effDateUtc,
        cycleEnd: openSub.cycleEnd,
        totalCycleDays: openSub.totalCycleDays,
      });

      if (rentDiffPaise !== 0) {
        openSub.adjustments = Number(openSub.adjustments || 0) + rentDiffPaise;
        const evalRes = evaluateSubscriptionStatus(openSub);
        openSub.totalAmount = evalRes.totalAmount;
        openSub.status = evalRes.status;
        await openSub.save();

        await createLedgerEntry({
          type: "ADJUSTMENT",
          amount: Math.abs(rentDiffPaise),
          direction: rentDiffPaise > 0 ? "CREDIT" : "DEBIT",
          accountBucket: "GENERAL",
          tenantId: tenant._id,
          buildingId: targetBed.buildingId || openSub.buildingId || null,
          subscriptionId: openSub._id,
          billingMonth: openSub.billingMonth,
          createdBy: actor._id,
          verifiedBy: actor._id,
          description: `Mid-cycle room shift rent adjustment (${oldRoom}/${oldBed} -> ${targetBed.roomNumber}/${targetBed.bedNumber})`,
        });
      }
    }

    await notifyUser({
      userId: tenant._id,
      title: "Room Shifted",
      message: `Your room has been updated from ${oldRoom}/${oldBed} to Room ${targetBed.roomNumber}, Bed ${targetBed.bedNumber}.`,
      category: "ROOM",
      relatedEntityType: "TenantStay",
      relatedEntityId: newStay._id,
      actionUrl: "/tenant",
    });

    await recordAuditLog({
      actor,
      action: "ROOM_SHIFTED",
      entityType: "User",
      entityId: tenant._id,
      summary: `Shifted ${tenant.name} from ${oldRoom}/${oldBed} to ${targetBed.roomNumber}/${targetBed.bedNumber}`,
      metadata: { oldRent, newMonthlyRentPaise, rentDiffPaise, reason },
      request,
    });

    return { tenant, stay: newStay, targetBed, rentDiffPaise };
  } catch (err) {
    // Rollback target bed and restore old bed if it was already released
    await RoomBed.updateOne(
      { _id: targetBed._id },
      { $set: { status: "VACANT", currentTenantId: null } }
    ).catch(() => {});
    if (releasedOldBed && oldBedId) {
      await RoomBed.updateOne(
        { _id: oldBedId, currentTenantId: null },
        { $set: { status: "OCCUPIED", currentTenantId: tenant._id } }
      ).catch(() => {});
    }
    throw err;
  }
}

/**
 * Execute tenant checkout:
 * - Calculates outstanding rent + electricity dues from open subscriptions.
 * - Computes itemized net refund.
 * - Releases bed, closes stay, archives tenant (never deletes financial history), revokes sessions.
 */
export async function checkoutTenant({ actor, tenantId, data, request = null }) {
  const preTenant = await User.findById(tenantId).lean();
  if (!preTenant || preTenant.role !== "TENANT") {
    throw new AppError("Active tenant not found.", 404, "NOT_FOUND");
  }
  assertCanAccessBuilding(actor, preTenant.currentBuildingId);
  if (preTenant.status !== "ACTIVE") {
    throw new AppError("Tenant is already checked out or inactive.", 409, "ALREADY_CHECKED_OUT");
  }

  const advAdjPaise = rupeesToPaise(data.advanceAdjustmentRupees || 0);
  if (advAdjPaise > 0 && actor.role !== "OWNER") {
    throw new AppError(
      "Only the Owner can apply a manual advance adjustment during checkout.",
      403,
      "FORBIDDEN"
    );
  }

  const checkoutUtc = parseIstDateString(data.checkoutDate);

  // Block checkout if any AC bill share is currently awaiting verification to avoid double-charging
  const pendingVerificationReadings = await MeterReading.find({
    status: { $in: ["SENT", "PARTIALLY_PAID"] },
    allocations: {
      $elemMatch: {
        tenantId: preTenant._id,
        status: "PENDING_VERIFICATION",
      },
    },
  })
    .select("roomNumber periodLabel billingMonth allocations")
    .lean();

  if (pendingVerificationReadings.length > 0) {
    const pendingTotal = pendingVerificationReadings.reduce((sum, r) => {
      const alloc = (r.allocations || []).find((a) => String(a.tenantId) === String(preTenant._id));
      return sum + Number(alloc?.amountPaise || 0);
    }, 0);
    const periods = pendingVerificationReadings
      .map((r) => `Room ${r.roomNumber} (${r.periodLabel || r.billingMonth})`)
      .join(", ");
    throw new AppError(
      `${preTenant.name} has a pending AC bill payment proof of ${formatINR(pendingTotal)} for ${periods}. Please approve or reject it under Electricity → AC Payments before completing checkout to prevent double-charging.`,
      409,
      "PENDING_AC_PAYMENT"
    );
  }

  // Atomically claim the checkout transition BEFORE any financial writes or refunds
  // so concurrent double-checkout requests cannot emit duplicate DEPOSIT_REFUND entries.
  const bScope = buildBuildingScopeFilter(actor, "currentBuildingId");
  const tenant = await User.findOneAndUpdate(
    { _id: tenantId, role: "TENANT", status: "ACTIVE", ...bScope },
    {
      $set: {
        status: "CHECKED_OUT",
        checkoutDate: checkoutUtc,
        currentBedId: null,
        tokenVersion: Number(preTenant.tokenVersion || 1) + 1,
      },
    },
    { new: true }
  );
  if (!tenant) {
    throw new AppError("Tenant checkout was already processed concurrently.", 409, "ALREADY_CHECKED_OUT");
  }

  const [openSubs, openAcReadings] = await Promise.all([
    Subscription.find({
      tenantId: tenant._id,
      status: { $ne: "CLOSED" },
    }),
    MeterReading.find({
      status: { $in: ["SENT", "PARTIALLY_PAID"] },
      "allocations.tenantId": tenant._id,
    }),
  ]);

  const { outstandingRentPaise, electricityDuesPaise: legacyElectricityDuesPaise } =
    splitOpenSubscriptionDues(openSubs);
  const acDuesPaise = computeOpenAcBillDues(openAcReadings, tenant._id);
  const electricityDuesPaise = legacyElectricityDuesPaise + acDuesPaise;

  // Use reconciled deposit held from ledger if receipts exist; otherwise fall back to agreed deposit
  // so legacy tenants without DEPOSIT_RECEIPT entries still settle cleanly.
  const depEntries = await LedgerEntry.find({
    tenantId: tenant._id,
    accountBucket: "SECURITY_DEPOSIT",
  })
    .select("type direction amount")
    .lean();
  const ledgerCollected = depEntries
    .filter((e) => e.type === "DEPOSIT_RECEIPT" && e.direction === "CREDIT")
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const ledgerOut = depEntries
    .filter((e) => (e.type === "DEPOSIT_REFUND" || e.type === "ADJUSTMENT") && e.direction === "DEBIT")
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const hasDepositLedger = depEntries.some((e) => e.type === "DEPOSIT_RECEIPT");
  const heldDepositPaise = hasDepositLedger
    ? Math.max(0, ledgerCollected - ledgerOut)
    : preTenant.depositStatus === "PENDING_COLLECTION"
      ? 0
      : Number(tenant.securityDeposit || 0);

  const settlement = calculateCheckoutSettlement({
    securityDepositPaise: heldDepositPaise,
    advanceAdjustmentPaise: advAdjPaise,
    outstandingRentPaise,
    electricityDuesPaise,
    damagesPaise: rupeesToPaise(data.damagesRupees || 0),
    noticePenaltyPaise: rupeesToPaise(data.noticePenaltyRupees || 0),
  });

  const totalDeductionsPaise =
    settlement.outstandingRent +
    settlement.electricityDues +
    settlement.damages +
    settlement.noticePenalty;
  const retainedDeductions = Math.min(heldDepositPaise, totalDeductionsPaise);

  const refundPaidNow = data.refundPaidNow !== false;
  const refundMode = data.refundMode || "UPI";
  const refundStatus =
    settlement.netRefund > 0
      ? refundPaidNow
        ? "PAID"
        : "PENDING"
      : settlement.netRefund < 0
        ? "RECEIVABLE"
        : "NOT_REQUIRED";

  const nextDepositStatus =
    heldDepositPaise <= 0
      ? preTenant.depositStatus === "PENDING_COLLECTION"
        ? "PENDING_COLLECTION"
        : "NOT_APPLICABLE"
      : settlement.netRefund > 0
        ? refundPaidNow
          ? "REFUNDED"
          : "REFUND_PENDING"
        : "FORFEITED";

  const receiptNumber = generateTxRef("CHK");
  const billingMonth = getIstCalendarParts(checkoutUtc).monthKey;

  // Update tenant's deposit status to reflect checkout outcome
  await User.updateOne(
    { _id: tenant._id },
    { $set: { depositStatus: nextDepositStatus } }
  );
  tenant.depositStatus = nextDepositStatus;

  // Release bed atomically using snapshot from preTenant
  if (preTenant.currentBedId) {
    await RoomBed.updateOne(
      { _id: preTenant.currentBedId, currentTenantId: tenant._id },
      { $set: { status: "VACANT", currentTenantId: null } }
    );
  }

  // Only close open subscriptions & settle AC shares when deposit/advance covers them; preserve arrears if netRefund < 0
  if (settlement.netRefund >= 0) {
    for (const sub of openSubs) {
      const duePaise = Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0));
      if (duePaise > 0) {
        const elecPart = Math.min(duePaise, Math.max(0, Number(sub.electricityShare || 0)));
        const rentPart = duePaise - elecPart;
        sub.paidAmount = Number(sub.paidAmount || 0) + duePaise;
        if (rentPart > 0) {
          await createLedgerEntry({
            type: "RENT_COLLECTION",
            amount: rentPart,
            direction: "CREDIT",
            accountBucket: "GENERAL",
            tenantId: tenant._id,
            buildingId: sub.buildingId || preTenant.currentBuildingId || null,
            subscriptionId: sub._id,
            billingMonth: sub.billingMonth || billingMonth,
            createdBy: actor._id,
            verifiedBy: actor._id,
            occurredAt: checkoutUtc,
            description: `Rent deducted from security deposit at checkout for ${tenant.name} (${receiptNumber})`,
          });
        }
        if (elecPart > 0) {
          await createLedgerEntry({
            type: "ELECTRICITY_COLLECTION",
            amount: elecPart,
            direction: "CREDIT",
            accountBucket: "GENERAL",
            tenantId: tenant._id,
            buildingId: sub.buildingId || preTenant.currentBuildingId || null,
            subscriptionId: sub._id,
            billingMonth: sub.billingMonth || billingMonth,
            createdBy: actor._id,
            verifiedBy: actor._id,
            occurredAt: checkoutUtc,
            description: `Electricity dues deducted from security deposit at checkout for ${tenant.name} (${receiptNumber})`,
          });
        }
      }
      sub.status = "CLOSED";
      await sub.save();
    }
    if (acDuesPaise > 0) {
      for (const reading of openAcReadings) {
        let modified = false;
        let deductedForReading = 0;
        for (const alloc of reading.allocations || []) {
          if (
            String(alloc.tenantId) === String(tenant._id) &&
            Number(alloc.amountPaise || 0) > 0 &&
            (alloc.status || "UNPAID") === "UNPAID"
          ) {
            alloc.status = "PAID";
            alloc.paidAt = checkoutUtc;
            alloc.paidByTenantName = "Deducted at Checkout";
            alloc.receiptNumber = receiptNumber;
            deductedForReading += Number(alloc.amountPaise || 0);
            modified = true;
          }
        }
        if (modified) {
          reading.status = computeAcReadingPaymentStatus(reading.allocations);
          await reading.save();
          if (deductedForReading > 0) {
            await createLedgerEntry({
              type: "ELECTRICITY_COLLECTION",
              amount: deductedForReading,
              direction: "CREDIT",
              accountBucket: "GENERAL",
              tenantId: tenant._id,
              buildingId: reading.buildingId || preTenant.currentBuildingId || null,
              billingMonth: reading.billingMonth || billingMonth,
              createdBy: actor._id,
              verifiedBy: actor._id,
              occurredAt: checkoutUtc,
              description: `AC electricity share deducted from security deposit at checkout for Room ${reading.roomNumber} (${receiptNumber})`,
            });
          }
        }
      }
    }
  }

  const activeStay = await TenantStay.findOne({
    tenantId: tenant._id,
    status: "ACTIVE",
  }).sort({ checkInDate: -1 });

  const checkoutPayload = {
    ...settlement,
    acDuesPaise,
    retainedDeductions,
    refundStatus,
    refundMode: settlement.netRefund > 0 && refundPaidNow ? refundMode : "",
    refundUtr: data.refundUtr || "",
    refundDate: checkoutUtc,
    refundPaidAt: settlement.netRefund > 0 && refundPaidNow ? checkoutUtc : null,
    receiptNumber,
    approvedBy: actor._id,
    notes: data.notes || "",
    agreedRefundNotes: data.agreedRefundNotes || "",
  };

  if (activeStay) {
    activeStay.status = "CHECKED_OUT";
    activeStay.checkOutDate = checkoutUtc;
    activeStay.depositStatus = nextDepositStatus;
    activeStay.checkoutSettlement = checkoutPayload;
    await activeStay.save();
  }

  await Session.updateMany(
    { userId: tenant._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  // Reconcile retained deductions in SECURITY_DEPOSIT so held fund drops cleanly to ₹0
  if (retainedDeductions > 0 && hasDepositLedger) {
    await createLedgerEntry({
      type: "ADJUSTMENT",
      amount: retainedDeductions,
      direction: "DEBIT",
      accountBucket: "SECURITY_DEPOSIT",
      tenantId: tenant._id,
      buildingId: preTenant.currentBuildingId || null,
      billingMonth,
      createdBy: actor._id,
      verifiedBy: actor._id,
      occurredAt: checkoutUtc,
      description: `Deposit retained against checkout dues/damages for ${tenant.name} (${receiptNumber})`,
    });
  }

  if (settlement.netRefund > 0 && refundPaidNow) {
    await createLedgerEntry({
      type: "DEPOSIT_REFUND",
      amount: settlement.netRefund,
      direction: "DEBIT",
      accountBucket: "SECURITY_DEPOSIT",
      tenantId: tenant._id,
      buildingId: preTenant.currentBuildingId || null,
      billingMonth,
      createdBy: actor._id,
      verifiedBy: actor._id,
      occurredAt: checkoutUtc,
      description: `Checkout net deposit refund (${refundMode}) for ${tenant.name} (${receiptNumber})${data.refundUtr ? ` UTR: ${data.refundUtr}` : ""}`,
    });
  }

  await recordAuditLog({
    actor,
    action: "TENANT_CHECKOUT",
    entityType: "User",
    entityId: tenant._id,
    summary: `Checked out ${tenant.name} from Room ${tenant.roomNumber}/${tenant.bedNumber}. Net refund: ${formatINR(settlement.netRefund)}`,
    metadata: { ...settlement, receiptNumber },
    request,
  });

  return { tenant, settlement: checkoutPayload };
}
