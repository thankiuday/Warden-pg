import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { recordAuditLog } from "@/lib/audit.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter, requireAuth, requireRole } from "@/lib/rbac.js";
import { cleanupUploadedFile, saveUploadedFile } from "@/lib/upload.js";
import { getMonthKey } from "@/lib/ist.js";
import { RoomChecklist, User } from "@/models/index.js";

export const dynamic = "force-dynamic";

const checklistSchema = z.object({
  type: z.enum(["MOVE_IN", "MOVE_OUT"]),
  tenantId: z.string().min(1),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        condition: z.enum(["GOOD", "MINOR_WEAR", "DAMAGED", "MISSING"]).default("GOOD"),
        note: z.string().trim().max(200).optional().default(""),
      })
    )
    .max(30)
    .default([]),
  notes: z.string().trim().max(400).optional().default(""),
});

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const tenantId = searchParams.get("tenantId") || null;

    let filter = {};
    if (actor.role === "TENANT") {
      filter = { tenantId: actor._id };
    } else {
      filter = {
        ...buildBuildingScopeFilter(actor, "buildingId", searchParams.get("buildingId") || null),
        ...(tenantId && mongoose.isValidObjectId(tenantId) ? { tenantId } : {}),
      };
    }

    const checklists = await RoomChecklist.find(filter)
      .select("+localPhotoPath")
      .populate("recordedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const mapped = checklists.map((c) => ({
      ...c,
      _id: String(c._id),
      hasPhoto: Boolean(c.localPhotoPath || c.cloudinaryUrl),
      photoUrl: c.localPhotoPath || c.cloudinaryUrl ? `/api/files/checklists/${c._id}` : "",
      localPhotoPath: undefined,
    }));

    return okResponse({ checklists: mapped });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const contentType = request.headers.get("content-type") || "";
    let payload;
    let photoFile = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      payload = Object.fromEntries(fd.entries());
      if (typeof payload.items === "string") {
        payload.items = JSON.parse(payload.items);
      }
      const f = fd.get("photo");
      if (f && typeof f === "object" && f.size > 0) photoFile = f;
    } else {
      payload = await request.json();
    }

    const parsed = checklistSchema.parse(payload);
    if (!mongoose.isValidObjectId(parsed.tenantId)) {
      throw new AppError("Invalid tenant ID.", 400, "INVALID_ID");
    }

    const tenant = await User.findById(parsed.tenantId).lean();
    if (!tenant || tenant.role !== "TENANT") {
      throw new AppError("Tenant not found.", 404, "NOT_FOUND");
    }
    assertCanAccessBuilding(actor, tenant.currentBuildingId);

    let savedFile = null;
    if (photoFile) {
      savedFile = await saveUploadedFile({
        file: photoFile,
        category: "checklist",
        monthKey: getMonthKey(),
        allowPdf: false,
      });
    }

    try {
      const checklist = await RoomChecklist.create({
        type: parsed.type,
        tenantId: tenant._id,
        tenantName: tenant.name,
        buildingId: tenant.currentBuildingId || null,
        buildingName: tenant.buildingName || "",
        roomNumber: tenant.roomNumber || "-",
        bedNumber: tenant.bedNumber || "-",
        items: parsed.items,
        notes: parsed.notes,
        localPhotoPath: savedFile?.relativePath || "",
        cloudinaryUrl: savedFile?.cloudinaryUrl || "",
        cloudinaryPublicId: savedFile?.cloudinaryPublicId || "",
        mimeType: savedFile?.mimeType || "",
        recordedBy: actor._id,
      });

      await recordAuditLog({
        actor,
        action: `ROOM_CHECKLIST_${parsed.type}`,
        entityType: "RoomChecklist",
        entityId: checklist._id,
        summary: `Saved ${parsed.type} checklist for ${tenant.name} (Room ${tenant.roomNumber}/${tenant.bedNumber})`,
        request,
      });

      return okResponse(
        {
          checklist: {
            ...checklist.toObject(),
            _id: String(checklist._id),
            hasPhoto: Boolean(savedFile),
            photoUrl: savedFile ? `/api/files/checklists/${checklist._id}` : "",
            localPhotoPath: undefined,
          },
        },
        `${parsed.type === "MOVE_IN" ? "Move-in" : "Move-out"} checklist saved`,
        201
      );
    } catch (err) {
      if (savedFile) await cleanupUploadedFile(savedFile);
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
