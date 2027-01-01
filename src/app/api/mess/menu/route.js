import { z } from "zod";
import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, requireAuth, requireRole } from "@/lib/rbac.js";
import { MessMenu } from "@/models/index.js";

export const dynamic = "force-dynamic";

const DEFAULT_DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((day) => ({
  day,
  breakfast: "",
  lunch: "",
  dinner: "",
}));

const updateMenuSchema = z.object({
  buildingId: z.string().nullable().optional(),
  enabled: z.boolean().default(true),
  days: z
    .array(
      z.object({
        day: z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]),
        breakfast: z.string().trim().max(160).optional().default(""),
        lunch: z.string().trim().max(160).optional().default(""),
        dinner: z.string().trim().max(160).optional().default(""),
      })
    )
    .max(7),
});

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const requestedBuildingId = searchParams.get("buildingId") || null;
    const buildingId =
      actor.role === "TENANT"
        ? actor.currentBuildingId || null
        : requestedBuildingId && requestedBuildingId !== "ALL"
          ? requestedBuildingId
          : null;

    let menu = buildingId ? await MessMenu.findOne({ buildingId }).lean() : null;
    if (!menu) menu = await MessMenu.findOne({ buildingId: null }).lean();

    return okResponse({
      menu: menu || { buildingId, enabled: true, days: DEFAULT_DAYS },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const body = await request.json();
    const parsed = updateMenuSchema.parse(body);
    const targetBuildingId = parsed.buildingId || null;
    if (targetBuildingId) assertCanAccessBuilding(actor, targetBuildingId);

    const menu = await MessMenu.findOneAndUpdate(
      { buildingId: targetBuildingId },
      { $set: { enabled: parsed.enabled, days: parsed.days, updatedBy: actor._id } },
      { upsert: true, new: true }
    );

    return okResponse({ menu }, "Weekly mess menu saved");
  } catch (err) {
    return handleApiError(err);
  }
}
