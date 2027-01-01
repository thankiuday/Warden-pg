import { z } from "zod";
import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { getIstCalendarParts } from "@/lib/ist.js";
import { buildBuildingScopeFilter, requireAuth, requireRole } from "@/lib/rbac.js";
import { MealSkip, User } from "@/models/index.js";

export const dynamic = "force-dynamic";

const skipSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: z.enum(["BREAKFAST", "LUNCH", "DINNER"]),
  skipped: z.boolean(),
});

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const dateKey = searchParams.get("dateKey") || getIstCalendarParts().dateKey;

    if (actor.role === "TENANT") {
      const skips = await MealSkip.find({ tenantId: actor._id, dateKey }).lean();
      return okResponse({ dateKey, skips });
    }

    const bScope = buildBuildingScopeFilter(actor, "buildingId", searchParams.get("buildingId") || null);
    const uScope = buildBuildingScopeFilter(actor, "currentBuildingId", searchParams.get("buildingId") || null);

    const [skips, activeTenantsCount] = await Promise.all([
      MealSkip.find({ dateKey, skipped: true, ...bScope }).lean(),
      User.countDocuments({ role: "TENANT", status: "ACTIVE", isDeleted: { $ne: true }, ...uScope }),
    ]);

    const skippedCounts = { BREAKFAST: 0, LUNCH: 0, DINNER: 0 };
    for (const s of skips) {
      if (s.mealType in skippedCounts) skippedCounts[s.mealType] += 1;
    }

    return okResponse({
      dateKey,
      activeTenantsCount,
      skippedCounts,
      expectedCounts: {
        BREAKFAST: Math.max(0, activeTenantsCount - skippedCounts.BREAKFAST),
        LUNCH: Math.max(0, activeTenantsCount - skippedCounts.LUNCH),
        DINNER: Math.max(0, activeTenantsCount - skippedCounts.DINNER),
      },
      skips,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["TENANT"]);
    const body = await request.json();
    const parsed = skipSchema.parse(body);

    const record = await MealSkip.findOneAndUpdate(
      { tenantId: actor._id, dateKey: parsed.dateKey, mealType: parsed.mealType },
      {
        $set: {
          tenantName: actor.name,
          buildingId: actor.currentBuildingId || null,
          roomNumber: actor.roomNumber || "",
          skipped: parsed.skipped,
        },
      },
      { upsert: true, new: true }
    );

    return okResponse(
      { skip: record },
      parsed.skipped ? `Marked ${parsed.mealType.toLowerCase()} as skipping` : `Marked ${parsed.mealType.toLowerCase()} as eating`
    );
  } catch (err) {
    return handleApiError(err);
  }
}
