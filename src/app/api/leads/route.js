import { z } from "zod";
import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { parseIstDateString } from "@/lib/ist.js";
import { rupeesToPaise } from "@/lib/money.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter, requireRole } from "@/lib/rbac.js";
import { Building, Lead } from "@/models/index.js";

export const dynamic = "force-dynamic";

const createLeadSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  buildingId: z.string().nullable().optional(),
  preferredRoomType: z.enum(["AC", "NON_AC", "ANY"]).default("ANY"),
  preferredSharing: z.string().trim().max(30).optional().default(""),
  expectedMoveInDate: z.string().optional().default(""),
  followUpDate: z.string().optional().default(""),
  budgetRupees: z.coerce.number().min(0).max(500000).optional().default(0),
  source: z.string().trim().max(40).optional().default("WALK_IN"),
  notes: z.string().trim().max(400).optional().default(""),
});

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "ALL";
    const filter = {
      ...buildBuildingScopeFilter(actor, "buildingId", searchParams.get("buildingId") || null),
      ...(status !== "ALL" ? { status } : {}),
    };
    const leads = await Lead.find(filter).sort({ createdAt: -1 }).limit(150).lean();
    return okResponse({ leads });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const body = await request.json();
    const parsed = createLeadSchema.parse(body);

    let buildingName = "";
    if (parsed.buildingId) {
      assertCanAccessBuilding(actor, parsed.buildingId);
      const b = await Building.findById(parsed.buildingId).select("name").lean();
      buildingName = b?.name || "";
    }

    const lead = await Lead.create({
      name: parsed.name,
      phone: parsed.phone,
      buildingId: parsed.buildingId || null,
      buildingName,
      preferredRoomType: parsed.preferredRoomType,
      preferredSharing: parsed.preferredSharing,
      expectedMoveInDate: parsed.expectedMoveInDate ? parseIstDateString(parsed.expectedMoveInDate) : null,
      followUpDate: parsed.followUpDate ? parseIstDateString(parsed.followUpDate) : null,
      budgetPaise: rupeesToPaise(parsed.budgetRupees || 0),
      source: parsed.source,
      notes: parsed.notes,
      status: "NEW",
      createdBy: actor._id,
    });

    return okResponse({ lead }, "Enquiry added", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
