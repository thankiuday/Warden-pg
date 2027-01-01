"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Send, XCircle } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  InputField,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import { FeedSkeleton, PullToRefresh } from "@/components/ui/mobile";
import { formatDateDDMMMYYYY } from "@/lib/clientFormat.js";

export default function TenantLeaveNoticePage() {
  const { showToast } = useToast();
  const [notices, setNotices] = useState([]);
  const [noticePeriodDays, setNoticePeriodDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [checkoutDate, setCheckoutDate] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [withdrawTarget, setWithdrawTarget] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch("/api/leave-notices");
      setNotices(res.notices || []);
      setNoticePeriodDays(Number(res.noticePeriodDays ?? 30));
    } catch (err) {
      setLoadError(err.message || "Could not load leave notices.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeNotice = notices.find((n) => ["PENDING", "ACKNOWLEDGED"].includes(n.status)) || null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!checkoutDate) {
      showToast("Please select your intended checkout date.", "error");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch("/api/leave-notices", {
        method: "POST",
        body: { intendedCheckoutDate: checkoutDate, reason: reason.trim() },
      });
      showToast("Leave notice submitted! Owner & Warden notified.");
      setCheckoutDate("");
      setReason("");
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!withdrawTarget) return;
    try {
      await apiFetch(`/api/leave-notices/${withdrawTarget._id}`, {
        method: "PATCH",
        body: { action: "WITHDRAW" },
      });
      showToast("Leave notice withdrawn");
      setWithdrawTarget(null);
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  return (
    <PullToRefresh onRefresh={loadData}>
      <div className="space-y-4">
        <PageHeader
          title="Leave Notice"
          description={`Required notice period: ${noticePeriodDays} days before vacating.`}
        />

        {loading ? (
          <FeedSkeleton count={3} />
        ) : loadError ? (
          <ErrorState message={loadError} onRetry={loadData} />
        ) : (
          <>
            {!activeNotice ? (
              <form
                onSubmit={handleSubmit}
                className="space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-sm"
              >
                <h2 className="text-sm font-bold text-foreground">Submit Vacating Notice</h2>
                <p className="text-xs text-muted-foreground">
                  Give at least <strong>{noticePeriodDays} days</strong> notice to avoid short-notice deduction from your security deposit.
                </p>
                <InputField
                  id="ln-date"
                  type="date"
                  label="Intended Checkout Date"
                  required
                  value={checkoutDate}
                  onValueChange={setCheckoutDate}
                />
                <TextareaField
                  id="ln-reason"
                  label="Reason (optional)"
                  rows={2}
                  value={reason}
                  onValueChange={setReason}
                  placeholder="e.g., Moving to a new city / job change"
                />
                <Button type="submit" loading={submitting} className="w-full">
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Submit Leave Notice
                </Button>
              </form>
            ) : (
              <div className="space-y-2 rounded-2xl border border-primary/30 bg-primary-soft/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-foreground">Active Leave Notice</p>
                  <StatusPill status={activeNotice.status} />
                </div>
                <p className="text-xs text-foreground">
                  Checkout Date: <strong>{formatDateDDMMMYYYY(activeNotice.intendedCheckoutDate)}</strong>
                </p>
                <p className="text-xs text-muted-foreground">
                  Notice given: {activeNotice.noticeDaysGiven} days (policy: {activeNotice.requiredNoticeDays} days)
                  {activeNotice.isShortNotice ? ` · Short by ${activeNotice.shortNoticeDays} days` : ""}
                </p>
                {activeNotice.staffNote ? (
                  <p className="rounded-xl bg-surface px-3 py-1.5 text-xs text-foreground">
                    Staff note: {activeNotice.staffNote}
                  </p>
                ) : null}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setWithdrawTarget(activeNotice)}
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Withdraw Notice
                </Button>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Notice History
              </h3>
              {notices.length === 0 ? (
                <EmptyState
                  icon={CalendarClock}
                  title="No previous notices"
                  description="Submitted leave notices will be saved here."
                />
              ) : (
                <div className="space-y-2">
                  {notices.map((n) => (
                    <div
                      key={n._id}
                      className="flex items-center justify-between rounded-2xl border border-border bg-surface p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-bold text-foreground">
                          Checkout: {formatDateDDMMMYYYY(n.intendedCheckoutDate)}
                        </p>
                        <p className="text-muted-foreground">
                          Submitted {formatDateDDMMMYYYY(n.noticeSubmittedAt)}
                        </p>
                      </div>
                      <StatusPill status={n.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        <ConfirmDialog
          open={Boolean(withdrawTarget)}
          onClose={() => setWithdrawTarget(null)}
          title="Withdraw Leave Notice?"
          description="Your bed will remain active and the Owner & Warden will be notified."
          confirmLabel="Withdraw"
          variant="danger"
          onConfirm={handleWithdraw}
        />
      </div>
    </PullToRefresh>
  );
}
