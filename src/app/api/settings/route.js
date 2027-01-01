import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireAuth, requireRole } from "@/lib/rbac.js";
import { updateSettingsSchema } from "@/lib/validators.js";
import { rupeesToPaise } from "@/lib/money.js";
import { recordAuditLog } from "@/lib/audit.js";
import { getOrCreatePgSettings } from "@/lib/services/settingsService.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import { PgSettings } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const settings =
      actor.role === "TENANT" && actor.currentBuildingId
        ? await getEffectiveSettingsForBuilding(actor.currentBuildingId)
        : await getOrCreatePgSettings();

    if (actor.role === "TENANT") {
      return okResponse({
        settings: {
          pgName: settings.pgName,
          address: settings.address,
          city: settings.city,
          contactPhone: settings.contactPhone,
          wifiSsid: settings.wifiSsid,
          wifiPassword: actor.currentBuildingId ? settings.wifiPassword : "",
          houseRules: settings.houseRules,
          noticePeriodDays: settings.noticePeriodDays,
          requirePaymentScreenshot: settings.requirePaymentScreenshot,
          allowPartialPayments: settings.allowPartialPayments,
          building: settings.building || null,
        },
      });
    }

    if (actor.role === "WARDEN") {
      return okResponse({
        settings: {
          pgName: settings.pgName,
          address: settings.address,
          city: settings.city,
          contactPhone: settings.contactPhone,
          houseRules: settings.houseRules,
          noticePeriodDays: settings.noticePeriodDays,
          noticePenaltyDays: settings.noticePenaltyDays,
          securityDepositEnabled: settings.securityDepositEnabled,
          defaultSecurityDepositMonths: settings.defaultSecurityDepositMonths,
          defaultBillingCycleType: settings.defaultBillingCycleType,
          electricityRatePerUnitPaise: settings.electricityRatePerUnitPaise,
          electricityFreeUnitsPerRoom: settings.electricityFreeUnitsPerRoom,
          electricitySharingPolicy: settings.electricitySharingPolicy,
          allowPartialPayments: settings.allowPartialPayments,
          requirePaymentScreenshot: settings.requirePaymentScreenshot,
        },
      });
    }

    return okResponse({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER"]);
    const body = await request.json();
    const parsed = updateSettingsSchema.parse(body);
    await getOrCreatePgSettings();

    const update = { updatedBy: actor._id };
    const directFields = [
      "pgName",
      "address",
      "city",
      "contactPhone",
      "contactEmail",
      "wifiSsid",
      "wifiPassword",
      "defaultBillingCycleType",
      "electricitySharingPolicy",
      "fixedBillingDay",
      "paymentGraceDays",
      "overdueRepeatDays",
      "securityDepositEnabled",
      "defaultSecurityDepositMonths",
      "noticePeriodDays",
      "noticePenaltyDays",
      "electricityFreeUnitsPerRoom",
      "allowPartialPayments",
      "requirePaymentScreenshot",
      "reminderDaysBeforeDue",
      "emailNotificationsEnabled",
    ];
    for (const f of directFields) {
      if (parsed[f] !== undefined) update[f] = parsed[f];
    }

    if (Array.isArray(parsed.houseRules)) {
      update.houseRules = parsed.houseRules.map((r) => r.trim()).filter(Boolean);
    }
    if (parsed.electricityRateRupees !== undefined) {
      update.electricityRatePerUnitPaise = rupeesToPaise(parsed.electricityRateRupees);
    }

    const updated = await PgSettings.findOneAndUpdate(
      { singletonKey: "DEFAULT" },
      { $set: update },
      { new: true, runValidators: true }
    ).lean();

    await recordAuditLog({
      actor,
      action: "PG_SETTINGS_UPDATED",
      entityType: "PgSettings",
      entityId: updated._id,
      summary: "Updated centralized PG configuration & financial policies",
      request,
    });

    return okResponse({ settings: updated }, "Settings saved");
  } catch (err) {
    return handleApiError(err);
  }
}
