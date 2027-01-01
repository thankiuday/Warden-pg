"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, MessageCircle, XCircle } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  BottomSheet,
  Button,
  EmptyState,
  ErrorState,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import {
  FeedSkeleton,
  HorizontalChipRail,
  PullToRefresh,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { formatDateDDMMMYYYY } from "@/lib/clientFormat.js";
import { buildLeaveAckWhatsappUrl } from "@/lib/whatsapp.js";

export function LeaveNoticesManager() {
  const { showToast } = useToast();
  const [notices, setNotices] = useState([]);
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [actionTarget, setActionTarget] = useState(null); // { notice, action }
  const [staffNote, setStaffNote] = useState("");
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch(`/api/leave-notices?status=${statusFilter}`);
      setNotices(res.notices || []);
    } catch (err) {
      setLoadError(err.message || "Could not load leave notices.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAction = async () => {
    if (!actionTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/leave-notices/${actionTarget.notice._id}`, {
        method: "PATCH",
        body: { action: actionTarget.action, staffNote: staffNote.trim() },
      });
      showToast(
        actionTarget.action === "ACKNOWLEDGE"
          ? "Leave notice acknowledged & tenant notified"
          : "Leave notice cancelled"
      );
      setActionTarget(null);
      setStaffNote("");
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PullToRefresh onRefresh={loadData}>
      <div className="space-y-4">
        <PageHeader
          title="Leave Notices"
          description="Track tenant vacating notices, short-notice shortfalls, and expected vacant beds."
        />

        <HorizontalChipRail
          ariaLabel="Filter leave notices"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "PENDING", label: "Pending" },
            { value: "ACKNOWLEDGED", label: "Acknowledged" },
            { value: "WITHDRAWN", label: "Withdrawn" },
            { value: "ALL", label: "All" },
          ]}
        />

        {loading ? (
          <FeedSkeleton count={3} />
        ) : loadError ? (
          <ErrorState message={loadError} onRetry={loadData} />
        ) : notices.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="No leave notices"
            description="When a tenant submits a vacating notice from their portal, it will appear here."
          />
        ) : (
          <div className="space-y-2.5">
            {notices.map((n) => {
              const waUrl = n.tenantPhone
                ? buildLeaveAckWhatsappUrl({
                    phone: n.tenantPhone,
                    tenantName: n.tenantName,
                    checkoutDateText: formatDateDDMMMYYYY(n.intendedCheckoutDate),
                    statusText: n.status.toLowerCase(),
                    pgName: n.buildingName || "Warden PG",
                  })
                : "";
              return (
                <div
                  key={n._id}
                  className="space-y-2 rounded-2xl border border-border bg-surface p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-foreground">
                          {n.tenantName} · Room {n.roomNumber}/{n.bedNumber}
                        </p>
                        <StatusPill status={n.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {n.buildingName ? `${n.buildingName} · ` : ""}
                        Leaving: <strong>{formatDateDDMMMYYYY(n.intendedCheckoutDate)}</strong>
                      </p>
                    </div>
                    {n.isShortNotice ? (
                      <span className="shrink-0 rounded-full bg-danger-soft px-2.5 py-1 text-[10px] font-bold text-danger">
                        Short by {n.shortNoticeDays}d
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-success-soft px-2.5 py-1 text-[10px] font-bold text-success">
                        Full notice ({n.noticeDaysGiven}d)
                      </span>
                    )}
                  </div>

                  {n.reason ? (
                    <p className="text-xs text-muted-foreground">Reason: {n.reason}</p>
                  ) : null}
                  {n.staffNote ? (
                    <p className="rounded-xl bg-muted/60 px-3 py-1.5 text-xs text-foreground">
                      Staff note: {n.staffNote}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {n.status === "PENDING" ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          setActionTarget({ notice: n, action: "ACKNOWLEDGE" });
                          setStaffNote("");
                        }}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Acknowledge
                      </Button>
                    ) : null}
                    {["PENDING", "ACKNOWLEDGED"].includes(n.status) ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setActionTarget({ notice: n, action: "CANCEL" });
                          setStaffNote("");
                        }}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Cancel
                      </Button>
                    ) : null}
                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-success/30 bg-success-soft px-3 text-xs font-bold text-success"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        WhatsApp
                      </a>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <BottomSheet
          open={Boolean(actionTarget)}
          onClose={() => !busy && setActionTarget(null)}
          title={
            actionTarget?.action === "ACKNOWLEDGE"
              ? "Acknowledge Leave Notice"
              : "Cancel Leave Notice"
          }
          subtitle={
            actionTarget
              ? `${actionTarget.notice.tenantName} — Checkout ${formatDateDDMMMYYYY(actionTarget.notice.intendedCheckoutDate)}`
              : ""
          }
        >
          <div className="space-y-3">
            <TextareaField
              id="ln-staff-note"
              label="Note for Tenant (optional)"
              rows={3}
              value={staffNote}
              onValueChange={setStaffNote}
              placeholder="e.g., Handover checklist will be done at 10 AM."
            />
            <SheetFooterBar>
              <Button variant="secondary" disabled={busy} onClick={() => setActionTarget(null)}>
                Close
              </Button>
              <Button
                loading={busy}
                variant={actionTarget?.action === "CANCEL" ? "danger" : "primary"}
                onClick={handleAction}
                className="flex-1"
              >
                {actionTarget?.action === "ACKNOWLEDGE" ? "Confirm Acknowledge" : "Confirm Cancel"}
              </Button>
            </SheetFooterBar>
          </div>
        </BottomSheet>
      </div>
    </PullToRefresh>
  );
}
