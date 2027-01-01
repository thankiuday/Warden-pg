import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, requireAuth } from "@/lib/rbac.js";
import { AcBillPaymentClaim, MeterReading, PaymentReceiver } from "@/models/index.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { user: actor } = await requireAuth(request, { checkCsrf: false });
    const { searchParams } = new URL(request.url);
    const buildingId = searchParams.get("buildingId") || null;
    const statusFilter = searchParams.get("status") || "ALL";

    if (actor.role === "TENANT") {
      const [bills, myPayments, receivers] = await Promise.all([
        MeterReading.find({
          status: { $in: ["SENT", "PARTIALLY_PAID", "PAID"] },
          "allocations.tenantId": actor._id,
        })
          .select("+localPhotoPath")
          .sort({ createdAt: -1 })
          .limit(50)
          .lean(),
        AcBillPaymentClaim.find({
          $or: [{ payerTenantId: actor._id }, { coveredTenantIds: actor._id }],
        })
          .select("+localFilePath")
          .populate("verifiedBy", "name role")
          .sort({ createdAt: -1 })
          .limit(100)
          .lean(),
        PaymentReceiver.find({ role: "OWNER", isActive: true })
          .select("+localQrPath")
          .sort({ isDefault: -1, createdAt: 1 })
          .lean(),
      ]);

      const mappedBills = bills.map((r) => {
        const myAlloc = (r.allocations || []).find(
          (a) => String(a.tenantId) === String(actor._id)
        );
        const unpaidShares = (r.allocations || []).filter(
          (a) => Number(a.amountPaise || 0) > 0 && (a.status || "UNPAID") === "UNPAID"
        );
        const unpaidTotalPaise = unpaidShares.reduce(
          (s, a) => s + Number(a.amountPaise || 0),
          0
        );

        return {
          _id: String(r._id),
          buildingName: r.buildingName || "",
          roomNumber: r.roomNumber,
          billingMonth: r.billingMonth,
          periodStart: r.periodStart || r.billingMonth,
          periodEnd: r.periodEnd || r.billingMonth,
          periodLabel: r.periodLabel || r.billingMonth,
          entryMode: r.entryMode || "METER_DIFF",
          previousReading: r.previousReading,
          currentReading: r.currentReading,
          unitsConsumed: r.unitsConsumed,
          ratePerUnitPaise: r.ratePerUnitPaise,
          totalBillPaise: r.totalBillPaise,
          status: r.status,
          notes: r.notes || "",
          hasPhoto: Boolean(r.localPhotoPath || r.cloudinaryUrl),
          photoUrl: r.localPhotoPath || r.cloudinaryUrl ? `/api/files/ac-meters/${r._id}` : "",
          approvedAt: r.approvedAt,
          createdAt: r.createdAt,
          myShare: myAlloc
            ? {
                tenantId: String(myAlloc.tenantId),
                bedNumber: myAlloc.bedNumber,
                amountPaise: Number(myAlloc.amountPaise || 0),
                status: myAlloc.status || "UNPAID",
                paidAt: myAlloc.paidAt || null,
                paidByTenantName: myAlloc.paidByTenantName || "",
                receiptNumber: myAlloc.receiptNumber || "",
              }
            : null,
          roommates: (r.allocations || []).map((a) => ({
            tenantId: String(a.tenantId),
            tenantName: a.tenantName,
            bedNumber: a.bedNumber,
            amountPaise: Number(a.amountPaise || 0),
            status: a.status || "UNPAID",
            paidByTenantName: a.paidByTenantName || "",
            isSelf: String(a.tenantId) === String(actor._id),
          })),
          unpaidRoommatesCount: unpaidShares.length,
          unpaidTotalPaise,
        };
      });

      const mappedPayments = myPayments.map((p) => {
        const isPayer = String(p.payerTenantId) === String(actor._id);
        return {
          _id: String(p._id),
          meterReadingId: String(p.meterReadingId),
          roomNumber: p.roomNumber,
          periodLabel: p.periodLabel || p.billingMonth,
          billingMonth: p.billingMonth,
          payerTenantName: p.payerTenantName,
          isPayer,
          paymentScope: p.paymentScope,
          coveredShares: (p.coveredShares || []).map((cs) => ({
            tenantName: cs.tenantName,
            bedNumber: cs.bedNumber,
            amountPaise: Number(cs.amountPaise || 0),
          })),
          amountPaidPaise: Number(p.amountPaidPaise || 0),
          // Hide payer's private UTR/screenshot from roommates who didn't pay
          utrNumber: isPayer ? p.utrNumber || "" : "",
          hasProofFile: isPayer && Boolean(p.localFilePath || p.cloudinaryUrl),
          proofUrl:
            isPayer && (p.localFilePath || p.cloudinaryUrl)
              ? `/api/files/ac-payments/${p._id}`
              : "",
          status: p.status,
          rejectionReason: isPayer ? p.rejectionReason || "" : "",
          receiptNumber: p.receiptNumber || "",
          verifiedAt: p.verifiedAt,
          createdAt: p.createdAt,
        };
      });

      const mappedReceivers = receivers.map((rec) => ({
        _id: String(rec._id),
        role: rec.role,
        receiverName: rec.receiverName,
        upiId: rec.upiId,
        isDefault: Boolean(rec.isDefault),
        qrUrl: rec.localQrPath ? `/api/files/qr/${rec._id}` : "",
      }));

      return okResponse({
        bills: mappedBills,
        payments: mappedPayments,
        receivers: mappedReceivers,
        unpaidCount: mappedBills.filter((b) => b.myShare?.status === "UNPAID").length,
      });
    }

    // OWNER / WARDEN (read-only for Warden; Owner verifies payments)
    const bScope = buildBuildingScopeFilter(actor, "buildingId", buildingId);
    const claimQuery = { ...bScope };
    if (statusFilter && statusFilter !== "ALL") claimQuery.status = statusFilter;

    const payments = await AcBillPaymentClaim.find(claimQuery)
      .select("+localFilePath")
      .populate("verifiedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const mapped = payments.map((p) => ({
      ...p,
      _id: String(p._id),
      meterReadingId: String(p.meterReadingId),
      hasProofFile: actor.role === "OWNER" && Boolean(p.localFilePath || p.cloudinaryUrl),
      proofUrl:
        actor.role === "OWNER" && (p.localFilePath || p.cloudinaryUrl)
          ? `/api/files/ac-payments/${p._id}`
          : "",
      utrNumber: actor.role === "OWNER" ? p.utrNumber || "" : "",
      localFilePath: undefined,
    }));

    return okResponse({
      payments: mapped,
      summary: {
        pendingCount: mapped.filter((p) => p.status === "PENDING").length,
        pendingTotalPaise: mapped
          .filter((p) => p.status === "PENDING")
          .reduce((s, p) => s + Number(p.amountPaidPaise || 0), 0),
        approvedTotalPaise: mapped
          .filter((p) => p.status === "APPROVED")
          .reduce((s, p) => s + Number(p.amountPaidPaise || 0), 0),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
