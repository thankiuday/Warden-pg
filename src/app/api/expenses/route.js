import mongoose from "mongoose";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { assertCanAccessBuilding, buildBuildingScopeFilter, requireRole } from "@/lib/rbac.js";
import { createExpenseSchema } from "@/lib/validators.js";
import { getMonthKey } from "@/lib/ist.js";
import { formatINR, rupeesToPaise } from "@/lib/money.js";
import { cleanupUploadedFile, saveUploadedFile } from "@/lib/upload.js";
import { recordAuditLog } from "@/lib/audit.js";
import { createLedgerEntry } from "@/lib/ledger.js";
import { notifyRoles } from "@/lib/services/notificationService.js";
import { Building, Expense } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const billingMonth = searchParams.get("billingMonth");
    const status = searchParams.get("status");
    const buildingId = searchParams.get("buildingId");

    const filter = {};
    if (billingMonth && billingMonth !== "ALL") filter.billingMonth = billingMonth;
    if (status && status !== "ALL") filter.approvalStatus = status;

    if (buildingId === "SHARED") {
      if (actor.role !== "OWNER") {
        const assigned = Array.isArray(actor.assignedBuildingIds)
          ? actor.assignedBuildingIds.map(String).filter(Boolean)
          : [];
        if (assigned.length > 0) {
          throw new AppError("Only Owner can view shared unscoped expenses.", 403, "BUILDING_FORBIDDEN");
        }
      }
      filter.buildingId = null;
    } else {
      Object.assign(filter, buildBuildingScopeFilter(actor, "buildingId", buildingId));
    }

    const expenses = await Expense.find(filter)
      .select("+localBillPhotoPath")
      .populate("loggedBy", "name role")
      .populate("approvedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(250)
      .lean();

    const mapped = expenses.map((e) => ({
      ...e,
      hasBillPhoto: Boolean(e.localBillPhotoPath || e.cloudinaryUrl),
      billPhotoUrl:
        e.localBillPhotoPath || e.cloudinaryUrl ? `/api/files/expenses/${e._id}` : "",
      localBillPhotoPath: undefined,
    }));

    return okResponse({ expenses: mapped });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const contentType = request.headers.get("content-type") || "";
    let payload;
    let file = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      payload = Object.fromEntries(fd.entries());
      const f = fd.get("billPhoto");
      if (f && typeof f === "object" && f.size > 0) file = f;
    } else {
      payload = await request.json();
    }

    const parsed = createExpenseSchema.parse(payload);
    const billingMonth = parsed.billingMonth || getMonthKey();
    const amountPaise = rupeesToPaise(parsed.amountRupees);

    let saved = null;
    if (file) {
      saved = await saveUploadedFile({
        file,
        category: "expense",
        monthKey: billingMonth,
        allowPdf: false,
      });
    }

    const isOwnerAutoApproved = actor.role === "OWNER";

    try {
      let buildingId = null;
      let buildingName = "";
      if (payload.buildingId && payload.buildingId !== "SHARED") {
        if (!mongoose.isValidObjectId(payload.buildingId)) {
          throw new AppError("Invalid building ID.", 400, "INVALID_ID");
        }
        const b = await Building.findById(payload.buildingId).select("name").lean();
        if (!b) {
          throw new AppError("Building not found.", 404, "NOT_FOUND");
        }
        assertCanAccessBuilding(actor, b._id);
        buildingId = b._id;
        buildingName = b.name;
      } else if (actor.role === "WARDEN") {
        const assigned = Array.isArray(actor.assignedBuildingIds)
          ? actor.assignedBuildingIds.map(String).filter(Boolean)
          : [];
        if (assigned.length > 0) {
          const b = await Building.findById(assigned[0]).select("name").lean();
          if (b) {
            buildingId = b._id;
            buildingName = b.name;
          }
        }
      }

      const expense = await Expense.create({
        billingMonth,
        buildingId,
        buildingName,
        amount: amountPaise,
        category: parsed.category,
        paidFrom: parsed.paidFrom,
        note: parsed.note,
        localBillPhotoPath: saved?.relativePath || "",
        cloudinaryUrl: saved?.cloudinaryUrl || "",
        cloudinaryPublicId: saved?.cloudinaryPublicId || "",
        loggedBy: actor._id,
        approvalStatus: isOwnerAutoApproved ? "APPROVED" : "PENDING",
        approvedBy: isOwnerAutoApproved ? actor._id : null,
        approvedAt: isOwnerAutoApproved ? new Date() : null,
      });

      if (isOwnerAutoApproved) {
        await createLedgerEntry({
          type: "EXPENSE",
          amount: amountPaise,
          direction: "DEBIT",
          accountBucket: parsed.paidFrom === "WARDEN_CASH" ? "WARDEN_CASH" : "EXPENSE_OUTFLOW",
          expenseId: expense._id,
          billingMonth,
          createdBy: actor._id,
          verifiedBy: actor._id,
          description: `Expense (${parsed.category}): ${parsed.note}`,
        });
      } else {
        await notifyRoles({
          roles: ["OWNER"],
          title: "New Expense Logged by Warden",
          message: `${actor.name} logged ${formatINR(amountPaise)} (${parsed.category}) — ${parsed.note}`,
          category: "PAYMENT",
          relatedEntityType: "Expense",
          relatedEntityId: expense._id,
          actionUrl: "/owner/expenses",
        });
      }

      await recordAuditLog({
        actor,
        action: "EXPENSE_LOGGED",
        entityType: "Expense",
        entityId: expense._id,
        summary: `Logged ${formatINR(amountPaise)} expense (${parsed.category}, ${parsed.paidFrom})`,
        request,
      });

      return okResponse({ expense }, "Expense recorded", 201);
    } catch (err) {
      if (saved) await cleanupUploadedFile(saved);
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
