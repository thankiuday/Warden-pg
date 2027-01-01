import { z } from "zod";
import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { parseIstDateString } from "@/lib/ist.js";
import { rupeesToPaise } from "@/lib/money.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter, requireRole } from "@/lib/rbac.js";
import { AssetMaintenance, Building } from "@/models/index.js";

export const dynamic = "force-dynamic";

const createAssetSchema = z.object({
  buildingId: z.string().nullable().optional(),
  roomNumber: z.string().trim().max(20).optional().default(""),
  title: z.string().trim().min(2).max(120),
  category: z
    .enum(["AC_SERVICE", "RO_FILTER", "WATER_TANK", "WIFI_RENEWAL", "INVERTER_BATTERY", "FIRE_EXTINGUISHER", "PEST_CONTROL", "OTHER"])
    .default("OTHER"),
  intervalDays: z.coerce.number().int().min(7).max(730).default(90),
  nextDueDate: z.string().min(8),
  vendorName: z.string().trim().max(100).optional().default(""),
  vendorPhone: z.string().trim().max(20).optional().default(""),
  estimatedCostRupees: z.coerce.number().min(0).max(500000).optional().default(0),
  notes: z.string().trim().max(300).optional().default(""),
});

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const bScope = buildBuildingScopeFilter(actor, "buildingId", searchParams.get("buildingId") || null);
    const assets = await AssetMaintenance.find(bScope).sort({ nextDueAt: 1 }).limit(150).lean();
    return okResponse({ assets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const body = await request.json();
    const parsed = createAssetSchema.parse(body);

    let buildingName = "";
    if (parsed.buildingId) {
      assertCanAccessBuilding(actor, parsed.buildingId);
      const b = await Building.findById(parsed.buildingId).select("name").lean();
      buildingName = b?.name || "";
    }

    const asset = await AssetMaintenance.create({
      buildingId: parsed.buildingId || null,
      buildingName,
      roomNumber: parsed.roomNumber,
      title: parsed.title,
      category: parsed.category,
      intervalDays: parsed.intervalDays,
      nextDueAt: parseIstDateString(parsed.nextDueDate),
      vendorName: parsed.vendorName,
      vendorPhone: parsed.vendorPhone,
      estimatedCostPaise: rupeesToPaise(parsed.estimatedCostRupees || 0),
      notes: parsed.notes,
      createdBy: actor._id,
    });

    return okResponse({ asset }, "Maintenance schedule added", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
