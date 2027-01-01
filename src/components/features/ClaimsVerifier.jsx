"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Eye, Receipt, RotateCcw, X } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  BottomSheet,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  InputField,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  CopyChipButton,
  FeedSkeleton,
  HorizontalChipRail,
  MediaPreviewSheet,
  PullToRefresh,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { formatDateTimeIST, formatINR } from "@/lib/clientFormat.js";

const LOAD_STEP = 10;

export function ClaimsVerifier({ role = "OWNER", stickyTopClass }) {
  const { showToast } = useToast();
  const [allClaims, setAllClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [visibleCount, setVisibleCount] = useState(LOAD_STEP);

  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [reason, setReason] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [previewClaim, setPreviewClaim] = useState(null);

  const REJECT_CHIPS = [
    "UTR not found in bank statement",
    "Amount mismatch",
    "Blurry or incomplete screenshot",
    "Duplicate UTR / already claimed",
  ];

  const loadClaims = useCallback(async (signal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch("/api/claims?status=ALL", { signal });
      setAllClaims(data.claims || []);
      setVisibleCount(LOAD_STEP);
    } catch (err) {
      if (err?.errorCode === "ABORTED") return;
      setLoadError(err.message || "Could not load payment claims.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadClaims(controller.signal);
    return () => controller.abort();
  }, [loadClaims]);

  const counts = useMemo(() => {
    const map = { PENDING: 0, APPROVED: 0, REJECTED: 0, ALL: allClaims.length };
    for (const c of allClaims) {
      if (c.status in map) map[c.status] += 1;
    }
    return map;
  }, [allClaims]);

  const filteredClaims = useMemo(() => {
    if (statusFilter === "ALL") return allClaims;
    return allClaims.filter((c) => c.status === statusFilter);
  }, [allClaims, statusFilter]);

  const displayedClaims = filteredClaims.slice(0, visibleCount);
  const remaining = Math.max(0, filteredClaims.length - displayedClaims.length);

  const handleVerify = async (claimId, decision, rejectionReason = "") => {
    setBusyId(claimId);
    try {
      await apiFetch(`/api/claims/${claimId}/verify`, {
        method: "POST",
        body: { decision, rejectionReason },
      });
      showToast(
        decision === "APPROVE"
          ? "Payment approved & recorded in ledger"
          : "Claim rejected"
      );
      setApproveTarget(null);
      setRejectTarget(null);
      setPreviewClaim(null);
      setReason("");
      await loadClaims();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleReverse = async (claimId, revReason) => {
    setBusyId(claimId);
    try {
      await apiFetch(`/api/claims/${claimId}/reverse`, {
        method: "POST",
        body: { reason: revReason },
      });
      showToast("Payment reversed with offsetting ledger entry");
      setReverseTarget(null);
      setReason("");
      await loadClaims();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PullToRefresh onRefresh={() => loadClaims()}>
      <div className="space-y-3.5">
        <HorizontalChipRail
          sticky
          stickyTopClass={stickyTopClass}
          ariaLabel="Filter payment claims"
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v || "PENDING");
            setVisibleCount(LOAD_STEP);
          }}
          options={[
            { value: "PENDING", label: "Pending", count: counts.PENDING, urgent: true },
            { value: "APPROVED", label: "Approved", count: counts.APPROVED },
            { value: "REJECTED", label: "Rejected", count: counts.REJECTED },
            { value: "ALL", label: "All", count: counts.ALL },
          ]}
        />

        {role === "WARDEN" && statusFilter === "PENDING" && counts.PENDING > 0 && (
          <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
            <span className="font-medium">
              Warden QR queue · Tap screenshot to verify &amp; approve
            </span>
            <span className="tabular-nums font-bold text-warning">
              {counts.PENDING} left
            </span>
          </div>
        )}

        {loading ? (
          <FeedSkeleton rows={4} withChips={false} />
        ) : loadError ? (
          <ErrorState
            title="Could not load payment claims"
            message={loadError}
            onRetry={() => loadClaims()}
          />
        ) : filteredClaims.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={`No ${statusFilter === "ALL" ? "" : statusFilter.toLowerCase() + " "}payment claims`}
            description={
              role === "WARDEN"
                ? "Warden QR claims submitted by tenants will appear here."
                : "Submitted UPI payment proofs will appear here for verification."
            }
          />
        ) : (
          <div className="space-y-2.5">
            {displayedClaims.map((c) => (
              <div
                key={c._id}
                className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-card"
              >
                <div className="flex items-start gap-3 p-3.5 sm:p-4">
                  {/* Inline screenshot thumbnail for instant visual recognition */}
                  {c.proofUrl ? (
                    <button
                      type="button"
                      onClick={() => setPreviewClaim(c)}
                      aria-label={`Preview screenshot from ${c.tenantName}`}
                      className="tap-press relative h-16 w-14 shrink-0 overflow-hidden rounded-xl border border-border bg-muted"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={c.proofUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-slate-950/55 py-0.5 text-[9px] font-bold text-white">
                        <Eye className="h-2.5 w-2.5" aria-hidden="true" />
                      </span>
                    </button>
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <Receipt className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-sm font-bold text-foreground sm:text-base">
                          {c.tenantName}
                        </h3>
                        <p className="tabular-nums truncate text-xs text-muted-foreground">
                          Rm {c.roomNumber} · Bed {c.bedNumber} · {c.billingMonth}
                          {role === "OWNER" ? ` · ${c.paidTo} QR` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="tabular-nums font-display text-base font-bold text-foreground">
                          {formatINR(c.amountPaid)}
                        </p>
                        <StatusPill status={c.status} className="mt-0.5 h-5 px-2 text-[10px]" />
                      </div>
                    </div>

                    {/* Copyable UTR chip or Screenshot badge */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {c.utrNumber ? (
                        <CopyChipButton
                          text={c.utrNumber}
                          label={`UTR ${c.utrNumber}`}
                          copiedLabel="UTR Copied"
                          onCopied={() => showToast("UTR copied")}
                          className="tabular-nums min-h-[34px] rounded-lg px-2.5 text-[11px]"
                        />
                      ) : (
                        <span className="inline-flex min-h-[28px] items-center rounded-lg bg-success-soft px-2.5 text-[11px] font-semibold text-success">
                          Screenshot proof
                        </span>
                      )}

                      {c.status === "APPROVED" && (
                        <>
                          <a
                            href={`/api/claims/${c._id}/receipt`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="tap-press inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-success-soft px-2.5 text-[11px] font-semibold text-success hover:bg-success/15"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Receipt
                          </a>
                          {role === "OWNER" && (
                            <button
                              type="button"
                              disabled={busyId === c._id}
                              onClick={() => {
                                setReverseTarget(c);
                                setReason("");
                              }}
                              className="tap-press inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-danger-soft px-2.5 text-[11px] font-semibold text-danger hover:bg-danger/15"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Reverse
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      {formatDateTimeIST(c.createdAt)}
                    </p>

                    {c.rejectionReason && (
                      <p className="mt-2 rounded-xl bg-danger-soft px-3 py-1.5 text-xs font-medium text-danger">
                        {c.rejectionReason}
                      </p>
                    )}
                  </div>
                </div>

                {c.status === "PENDING" && (
                  <div className="grid grid-cols-2 divide-x divide-border/80 border-t border-border/80 bg-background/50">
                    <button
                      type="button"
                      disabled={busyId === c._id}
                      onClick={() => setApproveTarget(c)}
                      className="tap-press inline-flex min-h-[46px] items-center justify-center gap-1.5 text-xs font-bold text-success transition hover:bg-success-soft disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c._id}
                      onClick={() => {
                        setRejectTarget(c);
                        setReason("");
                      }}
                      className="tap-press inline-flex min-h-[46px] items-center justify-center gap-1.5 text-xs font-bold text-danger transition hover:bg-danger-soft disabled:opacity-50"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}

            {remaining > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + LOAD_STEP)}
                className="tap-press flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-border bg-surface text-xs font-bold text-foreground shadow-card hover:bg-muted"
              >
                Show more ({remaining} remaining)
              </button>
            )}
          </div>
        )}

        <ConfirmDialog
          open={Boolean(approveTarget)}
          onClose={() => setApproveTarget(null)}
          title="Approve Payment Claim?"
          message={`Confirm receipt of ${formatINR(approveTarget?.amountPaid || 0)} (${approveTarget?.utrNumber ? `UTR ${approveTarget.utrNumber}` : "screenshot proof"}) from ${approveTarget?.tenantName || "tenant"}? This creates an immutable ledger entry.`}
          confirmLabel="Approve & Record"
          variant="success"
          loading={busyId === approveTarget?._id}
          onConfirm={() => handleVerify(approveTarget._id, "APPROVE")}
        />

        <BottomSheet
          open={Boolean(rejectTarget)}
          onClose={() => setRejectTarget(null)}
          title="Reject Payment Claim"
          subtitle={
            rejectTarget
              ? `${rejectTarget.tenantName} · ${formatINR(rejectTarget.amountPaid)}`
              : ""
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerify(rejectTarget._id, "REJECT", reason);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-muted-foreground">
                Quick reasons
              </span>
              <div className="flex flex-wrap gap-1.5">
                {REJECT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setReason(chip)}
                    className={`tap-press min-h-[36px] rounded-full border px-3 py-1 text-xs font-medium transition ${
                      reason === chip
                        ? "border-danger bg-danger-soft text-danger"
                        : "border-border bg-background text-foreground hover:border-danger/40"
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
            <InputField
              id="rej-reason"
              name="rejectionReason"
              label="Rejection Reason (shown to tenant)"
              placeholder="e.g. UTR not found in bank statement"
              value={reason}
              onValueChange={setReason}
              required
            />
            <SheetFooterBar>
              <Button
                type="submit"
                variant="danger"
                loading={busyId === rejectTarget?._id}
                className="w-full"
              >
                Confirm Rejection
              </Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>

        {/* Owner-only Reversal Sheet for mistakenly approved claims */}
        <BottomSheet
          open={Boolean(reverseTarget)}
          onClose={() => setReverseTarget(null)}
          title="Reverse Approved Payment"
          subtitle={
            reverseTarget
              ? `Creates an offsetting REVERSAL entry for ${formatINR(reverseTarget.amountPaid)} (${reverseTarget.tenantName}).`
              : ""
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleReverse(reverseTarget._id, reason.trim());
            }}
            className="space-y-4"
          >
            <InputField
              id="rev-reason"
              label="Reversal Reason (min 3 chars)"
              placeholder="e.g., Duplicate approval / bank chargeback"
              value={reason}
              onValueChange={setReason}
              required
            />
            <SheetFooterBar>
              <Button variant="secondary" onClick={() => setReverseTarget(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="danger"
                loading={busyId === reverseTarget?._id}
                disabled={reason.trim().length < 3}
                className="flex-1"
              >
                Confirm Reversal
              </Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>

        {/* Full-bleed receipt lightbox with inline thumb-zone Approve / Reject */}
        <MediaPreviewSheet
          open={Boolean(previewClaim)}
          onClose={() => setPreviewClaim(null)}
          src={previewClaim?.proofUrl}
          title={previewClaim?.tenantName || "Payment Proof"}
          subtitle={
            previewClaim
              ? `${formatINR(previewClaim.amountPaid)} · ${previewClaim.billingMonth}${previewClaim.utrNumber ? ` · UTR ${previewClaim.utrNumber}` : ""}`
              : ""
          }
          footer={
            previewClaim?.status === "PENDING" ? (
              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  variant="danger"
                  disabled={busyId === previewClaim._id}
                  onClick={() => {
                    const target = previewClaim;
                    setPreviewClaim(null);
                    setRejectTarget(target);
                    setReason("");
                  }}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Reject
                </Button>
                <Button
                  variant="success"
                  loading={busyId === previewClaim._id}
                  onClick={() => {
                    const target = previewClaim;
                    setPreviewClaim(null);
                    setApproveTarget(target);
                  }}
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Approve
                </Button>
              </div>
            ) : null
          }
        />
      </div>
    </PullToRefresh>
  );
}
