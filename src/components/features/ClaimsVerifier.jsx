"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, CheckCircle2, Copy, ExternalLink, Image as ImageIcon, Receipt, X } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppPagination,
  AppSegmentedControl,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  InputField,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import { formatDateTimeIST, formatINR } from "@/lib/clientFormat.js";

const PAGE_SIZE = 8;

export function ClaimsVerifier({ role = "OWNER" }) {
  const { showToast } = useToast();
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [page, setPage] = useState(1);

  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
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
      const data = await apiFetch(`/api/claims?status=${statusFilter}`, { signal });
      setClaims(data.claims || []);
      setPage(1);
    } catch (err) {
      if (err?.errorCode === "ABORTED") return;
      setLoadError(err.message || "Could not load payment claims.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    const controller = new AbortController();
    loadClaims(controller.signal);
    return () => controller.abort();
  }, [loadClaims]);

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
      setReason("");
      await loadClaims();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const pageCount = Math.max(1, Math.ceil(claims.length / PAGE_SIZE));
  const pagedClaims = claims.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto pb-0.5">
        <AppSegmentedControl
          ariaLabel="Filter payment claims"
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v || "PENDING")}
          options={[
            { value: "PENDING", label: "PENDING" },
            { value: "APPROVED", label: "APPROVED" },
            { value: "REJECTED", label: "REJECTED" },
            { value: "ALL", label: "ALL" },
          ]}
        />
      </div>

      {loading ? (
        <SkeletonCard lines={4} />
      ) : loadError ? (
        <ErrorState title="Could not load payment claims" message={loadError} onRetry={() => loadClaims()} />
      ) : claims.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={`No ${statusFilter.toLowerCase()} payment claims`}
          description={
            role === "WARDEN"
              ? "Warden QR claims submitted by tenants will appear here."
              : "Submitted UPI payment proofs will appear here for verification."
          }
        />
      ) : (
        <div className="space-y-3">
          {pagedClaims.map((c) => (
            <Card key={c._id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-bold text-foreground">
                      {c.tenantName}
                    </h3>
                    <span className="tabular-nums text-xs text-muted-foreground">
                      Room {c.roomNumber} · Bed {c.bedNumber}
                    </span>
                  </div>
                  <p className="tabular-nums mt-1 text-lg font-bold text-foreground">
                    {formatINR(c.amountPaid)}
                  </p>
                  <p className="tabular-nums mt-0.5 text-xs text-muted-foreground">
                    {c.utrNumber ? (
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <span>
                          UTR: <span className="font-semibold text-foreground">{c.utrNumber}</span>
                        </span>
                        <button
                          type="button"
                          aria-label={`Copy UTR ${c.utrNumber}`}
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(c.utrNumber);
                              showToast("UTR copied");
                            } catch {
                              showToast(`Copy manually: ${c.utrNumber}`, "info");
                            }
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </span>
                    ) : (
                      <span className="font-semibold text-success">Screenshot proof</span>
                    )}{" "}
                    · {c.paidTo} QR · {c.billingMonth}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Submitted {formatDateTimeIST(c.createdAt)}
                  </p>
                </div>
                <StatusPill status={c.status} />
              </div>

              {(c.proofUrl || c.status === "APPROVED") && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {c.proofUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewClaim(c)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-primary hover:bg-primary-soft sm:min-h-[38px]"
                    >
                      <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      Preview Screenshot
                    </button>
                  )}
                  {c.status === "APPROVED" && (
                    <a
                      href={`/api/claims/${c._id}/receipt`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-success hover:bg-success-soft sm:min-h-[38px]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Receipt
                    </a>
                  )}
                </div>
              )}

              {c.rejectionReason && (
                <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
                  Rejected: {c.rejectionReason}
                </p>
              )}

              {c.status === "PENDING" && (
                <div className="mt-3 flex gap-2 border-t border-border pt-3">
                  <Button
                    variant="success"
                    className="flex-1"
                    loading={busyId === c._id}
                    onClick={() => setApproveTarget(c)}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Approve
                  </Button>
                  <Button
                    variant="danger"
                    className="flex-1"
                    disabled={busyId === c._id}
                    onClick={() => {
                      setRejectTarget(c);
                      setReason("");
                    }}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    Reject
                  </Button>
                </div>
              )}
            </Card>
          ))}

          <AppPagination
            page={page}
            pageCount={pageCount}
            onPageChange={setPage}
            ariaLabel="Payment claims pagination"
          />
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
            ? `${rejectTarget.tenantName} · ${rejectTarget.utrNumber ? `UTR ${rejectTarget.utrNumber}` : "Screenshot proof"}`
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
            <span className="block text-xs font-semibold text-muted-foreground">Quick reasons</span>
            <div className="flex flex-wrap gap-1.5">
              {REJECT_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setReason(chip)}
                  className="min-h-[36px] rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-foreground transition hover:border-danger/40 hover:bg-danger-soft hover:text-danger"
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
            placeholder="e.g. UTR not found in bank statement / amount mismatch"
            value={reason}
            onValueChange={setReason}
            required
          />
          <Button
            type="submit"
            variant="danger"
            loading={busyId === rejectTarget?._id}
            className="w-full"
          >
            Confirm Rejection
          </Button>
        </form>
      </BottomSheet>

      <BottomSheet
        open={Boolean(previewClaim)}
        onClose={() => setPreviewClaim(null)}
        title="Payment Proof Preview"
        subtitle={
          previewClaim
            ? `${previewClaim.tenantName} · ${formatINR(previewClaim.amountPaid)}${previewClaim.utrNumber ? ` · UTR ${previewClaim.utrNumber}` : ""}`
            : ""
        }
      >
        {previewClaim?.proofUrl && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border border-border bg-background">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewClaim.proofUrl}
                alt={`Payment proof from ${previewClaim.tenantName}`}
                className="max-h-[60vh] w-full object-contain"
              />
            </div>
            <a
              href={previewClaim.proofUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-primary hover:bg-primary-soft"
            >
              Open Full Size <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
