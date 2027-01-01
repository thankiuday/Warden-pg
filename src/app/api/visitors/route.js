import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { parseIstDateString } from "@/lib/ist.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter, requireAuth } from "@/lib/rbac.js";
import { User, VisitorLog } from "@/models/index.js";

export const dynamic = "force-dynamic";

const createVisitorSchema = z.object({
  kind: z.enum(["VISITOR", "LATE_ENTRY", "OVERNIGHT_LEAVE"]).default("VISITOR"),
  tenantId: z.string().nullable().optional(),
  buildingId: z.string().nullable().optional(),
  roomNumber: z.string().trim().max(20).optional().default(""),
  visitorName: z.string().trim().max(100).optional().default(""),
  visitorPhone: z.string().trim().max(20).optional().default(""),
  purpose: z.string().trim().max(240).optional().default(""),
  expectedReturnDate: z.string().optional().default(""),
});

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const filter =
      actor.role === "TENANT"
        ? { tenantId: actor._id }
        : buildBuildingScopeFilter(actor, "buildingId", searchParams.get("buildingId") || null);
    const logs = await VisitorLog.find(filter).sort({ createdAt: -1 }).limit(150).lean();
    return okResponse({ logs });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireAuth(request);
    const body = await request.json();
    const parsed = createVisitorSchema.parse(body);

    let tenantId = null;
    let tenantName = "";
    let buildingId = parsed.buildingId || null;
    let roomNumber = parsed.roomNumber;

    if (actor.role === "TENANT") {
      if (parsed.kind !== "OVERNIGHT_LEAVE") {
        throw new AppError("Tenants can only submit overnight leave requests.", 403, "FORBIDDEN");
      }
      tenantId = actor._id;
      tenantName = actor.name;
      buildingId = actor.currentBuildingId || null;
      roomNumber = actor.roomNumber || "";
    } else {
      if (parsed.tenantId && mongoose.isValidObjectId(parsed.tenantId)) {
        const t = await User.findById(parsed.tenantId).select("name currentBuildingId roomNumber").lean();
        if (t) {
          tenantId = t._id;
          tenantName = t.name;
          buildingId = buildingId || t.currentBuildingId || null;
          roomNumber = roomNumber || t.roomNumber || "";
        }
      }
      if (buildingId) assertCanAccessBuilding(actor, buildingId);
    }

    const log = await VisitorLog.create({
      kind: parsed.kind,
      buildingId,
      tenantId,
      tenantName,
      roomNumber,
      visitorName: parsed.visitorName,
      visitorPhone: parsed.visitorPhone,
      purpose: parsed.purpose,
      expectedReturnDate: parsed.expectedReturnDate ? parseIstDateString(parsed.expectedReturnDate) : null,
      status: "OPEN",
      recordedBy: actor._id,
    });

    return okResponse({ log }, "Log entry saved", 201);
  } catch (err) {
    return handleApiError(err);
  }
}
