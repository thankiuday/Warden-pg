import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { buildBuildingScopeFilter, buildClaimScopeFilter, buildTicketScopeFilter, requireRole } from "@/lib/rbac.js";
import { LeaveNotice, PaymentClaim, Ticket, User } from "@/models/index.js";

export const dynamic = "force-dynamic";

function escapeRegex(s) {
  return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request) {
  try {
    const { user: actor } = await requireRole(request, ["OWNER", "WARDEN"]);
    const { searchParams } = new URL(request.url);
    const q = String(searchParams.get("q") || "").trim();
    if (q.length < 2) return okResponse({ query: q, results: { tenants: [], tickets: [], claims: [], leaveNotices: [] } });

    const rx = new RegExp(escapeRegex(q), "i");
    const bScope = buildBuildingScopeFilter(actor, "buildingId");
    const uScope = buildBuildingScopeFilter(actor, "currentBuildingId");

    const [tenants, tickets, claims, leaveNotices] = await Promise.all([
      User.find({
        role: "TENANT",
        isDeleted: { $ne: true },
        ...uScope,
        $or: [{ name: rx }, { phone: rx }, { roomNumber: rx }],
      })
        .select("name phone roomNumber bedNumber status buildingName")
        .limit(8)
        .lean(),
      Ticket.find({
        ...buildTicketScopeFilter(actor),
        ...bScope,
        $or: [{ ticketCode: rx }, { subject: rx }, { roomNumber: rx }],
      })
        .select("ticketCode subject status roomNumber urgency")
        .limit(8)
        .lean(),
      PaymentClaim.find({
        ...buildClaimScopeFilter(actor),
        ...bScope,
        $or: [{ utrNumber: rx }, { receiptNumber: rx }, { tenantName: rx }],
      })
        .select("tenantName amountPaid status utrNumber receiptNumber billingMonth")
        .limit(8)
        .lean(),
      LeaveNotice.find({
        ...bScope,
        $or: [{ tenantName: rx }, { roomNumber: rx }],
      })
        .select("tenantName roomNumber intendedCheckoutDate status")
        .limit(5)
        .lean(),
    ]);

    return okResponse({ query: q, results: { tenants, tickets, claims, leaveNotices } });
  } catch (err) {
    return handleApiError(err);
  }
}
