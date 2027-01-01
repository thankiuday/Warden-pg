"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, Printer, Receipt, ShieldCheck } from "lucide-react";
import { useAppShell } from "@/components/layout/AppShell.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { BottomSheet, Button, EmptyState, ErrorState, StatusPill } from "@/components/ui/Primitives.jsx";
import {
  GroupedListSection,
  HorizontalChipRail,
  PassbookRow,
  PassbookSkeleton,
  PullToRefresh,
} from "@/components/ui/mobile";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

const LOAD_STEP = 12;

export default function TenantStatementPage() {
  const { setHeaderActions } = useAppShell();
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [visibleCount, setVisibleCount] = useState(LOAD_STEP);
  const [depositExpanded, setDepositExpanded] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const loadStatement = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const me = await apiFetch("/api/auth/me");
      const res = await apiFetch(`/api/tenants/${me.user._id}/statement`);
      setStatement(res);
      setVisibleCount(LOAD_STEP);
    } catch (err) {
      setLoadError(err.message || "Could not load your statement.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatement();
  }, [loadStatement]);

  useEffect(() => {
    if (!statement?.tenant?._id) return undefined;
    setHeaderActions(
      <button
        type="button"
        onClick={() => setExportOpen(true)}
        aria-label="Export statement"
        className="tap-press flex h-10 w-10 items-center justify-center rounded-xl text-foreground hover:bg-muted"
      >
        <Download className="h-4.5 w-4.5" aria-hidden="true" />
      </button>
    );
    return () => setHeaderActions(null);
  }, [statement?.tenant?._id, setHeaderActions]);

  // Auto-expand deposit card when navigated via #deposit anchor
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#deposit") {
      setDepositExpanded(true);
    }
  }, []);

  const allEntries = useMemo(() => statement?.ledgerEntries || [], [statement]);
  const filteredEntries = useMemo(
    () =>
      allEntries.filter((e) => {
        if (typeFilter === "ALL") return true;
        if (typeFilter === "DEPOSIT") return e.type.startsWith("DEPOSIT") || e.type.startsWith("ADVANCE");
        return e.type === typeFilter;
      }),
    [allEntries, typeFilter]
  );

  const displayedEntries = filteredEntries.slice(0, visibleCount);
  const remaining = Math.max(0, filteredEntries.length - displayedEntries.length);

  // Group ledger rows by Month Year for crisp passbook scanning
  const groupedByMonth = useMemo(() => {
    const groups = [];
    const idxMap = new Map();
    for (const e of displayedEntries) {
      const d = new Date(e.occurredAt);
      const label = Number.isNaN(d.getTime())
        ? "Entries"
        : d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
      if (!idxMap.has(label)) {
        idxMap.set(label, groups.length);
        groups.push({ label, items: [] });
      }
      groups[idxMap.get(label)].items.push(e);
    }
    return groups;
  }, [displayedEntries]);

  const showDeposit =
    statement &&
    (statement.tenant?.securityDeposit > 0 ||
      statement.summary?.depositsCollected > 0 ||
      statement.summary?.depositsRefunded > 0);

  return (
    <PullToRefresh onRefresh={loadStatement}>
      <div className="space-y-4">
        <PageHeader
          title="Financial Statement"
          description="Complete record of rent, electricity, deposits, and verified payments."
          hideActionsOnMobile
          actions={
            statement?.tenant?._id ? (
              <div className="flex items-center gap-2">
                <a
                  href={`/api/tenants/${statement.tenant._id}/statement?format=csv`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  CSV
                </a>
                <a
                  href={`/api/tenants/${statement.tenant._id}/statement?format=html`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Printable Statement
                </a>
              </div>
            ) : null
          }
        />

        {loading ? (
          <PassbookSkeleton />
        ) : loadError ? (
          <ErrorState title="Could not load statement" message={loadError} onRetry={loadStatement} />
        ) : statement ? (
          <>
            {/* Compact Hero Net Outstanding + 3-Stat Hairline Strip */}
            <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 p-4 text-white shadow-elevated sm:p-5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-200">
                Net Outstanding Balance
              </p>
              <p className="tabular-nums mt-0.5 font-display text-3xl font-bold tracking-tight">
                {formatINR(statement.summary.outstandingBalance)}
              </p>
              <div className="mt-3.5 grid grid-cols-3 divide-x divide-white/15 rounded-2xl bg-white/10 py-2.5 text-center backdrop-blur-sm">
                <div className="px-2">
                  <span className="block text-[10px] font-medium text-indigo-200">Billed</span>
                  <p className="tabular-nums mt-0.5 text-xs font-bold text-white">
                    {formatINR(statement.summary.totalBilled)}
                  </p>
                </div>
                <div className="px-2">
                  <span className="block text-[10px] font-medium text-indigo-200">Paid</span>
                  <p className="tabular-nums mt-0.5 text-xs font-bold text-emerald-300">
                    {formatINR(statement.summary.approvedPaymentsAmount)}
                  </p>
                </div>
                <div className="px-2">
                  <span className="block text-[10px] font-medium text-indigo-200">Pending</span>
                  <p className="tabular-nums mt-0.5 text-xs font-bold text-amber-300">
                    {formatINR(statement.summary.pendingClaimsAmount)}
                  </p>
                </div>
              </div>
            </div>

            {/* Collapsible Security Deposit Pass */}
            {showDeposit && (
              <div
                id="deposit"
                className="scroll-mt-20 overflow-hidden rounded-2xl border border-success/25 bg-surface shadow-card"
              >
                <button
                  type="button"
                  onClick={() => setDepositExpanded((v) => !v)}
                  className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-muted/40"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-bold text-foreground">
                      Security Deposit
                    </p>
                    <p className="tabular-nums text-xs text-muted-foreground">
                      Held: <strong className="text-success">{formatINR(statement.summary.netDepositBalance || 0)}</strong>
                      {" · "}Agreed: {formatINR(statement.tenant.securityDeposit || 0)}
                    </p>
                  </div>
                  <StatusPill
                    status={statement.summary.depositStatus || statement.tenant.depositStatus}
                    className="hidden h-5 px-2 text-[10px] sm:inline-flex"
                  />
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                      depositExpanded ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {depositExpanded && (
                  <div className="space-y-2.5 border-t border-border/70 bg-background/50 p-4 text-xs">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div>
                        <span className="text-muted-foreground">Agreed</span>
                        <p className="tabular-nums font-bold text-foreground">
                          {formatINR(statement.tenant.securityDeposit || 0)}
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Held</span>
                        <p className="tabular-nums font-bold text-success">
                          {formatINR(statement.summary.netDepositBalance || 0)}
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Refunded</span>
                        <p className="tabular-nums font-bold text-info">
                          {formatINR(statement.summary.depositsRefunded || 0)}
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Retained</span>
                        <p className="tabular-nums font-bold text-foreground">
                          {formatINR(statement.summary.depositsRetained || 0)}
                        </p>
                      </div>
                    </div>
                    {(statement.tenant.depositCollectedAt || statement.tenant.depositPaymentMode) && (
                      <p className="text-muted-foreground">
                        {[
                          statement.tenant.depositCollectedAt &&
                            `Collected ${formatDateDDMMMYYYY(statement.tenant.depositCollectedAt)}`,
                          statement.tenant.depositPaymentMode &&
                            `via ${statement.tenant.depositPaymentMode}`,
                          statement.tenant.depositPaymentRef &&
                            `Ref ${statement.tenant.depositPaymentRef}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                    {statement.tenant.depositTerms && (
                      <p className="rounded-xl bg-surface p-2.5 text-muted-foreground ring-1 ring-border/60">
                        <strong className="text-foreground">Terms:</strong> {statement.tenant.depositTerms}
                      </p>
                    )}
                    {statement.summary.refundPendingAmount > 0 && (
                      <p className="rounded-xl bg-warning-soft px-3 py-2 font-medium text-warning">
                        Checkout refund of {formatINR(statement.summary.refundPendingAmount)} pending from Owner.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Sticky Filter Rail */}
            <HorizontalChipRail
              sticky
              ariaLabel="Filter ledger entries"
              value={typeFilter}
              onChange={(v) => {
                setTypeFilter(v || "ALL");
                setVisibleCount(LOAD_STEP);
              }}
              options={[
                { value: "ALL", label: "All", count: allEntries.length },
                { value: "RENT_COLLECTION", label: "Rent Paid" },
                { value: "DEPOSIT", label: "Deposits" },
                { value: "ADJUSTMENT", label: "Adjustments" },
              ]}
            />

            {groupedByMonth.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title="No ledger entries match"
                description="Try switching the filter or check back after your next payment is verified."
              />
            ) : (
              <div className="space-y-4">
                {groupedByMonth.map((group) => (
                  <GroupedListSection key={group.label} title={group.label}>
                    {group.items.map((e) => (
                      <PassbookRow
                        key={e._id}
                        direction={e.direction === "CREDIT" ? "in" : "out"}
                        title={e.description || e.type.replace(/_/g, " ")}
                        subtitle={`${formatDateDDMMMYYYY(e.occurredAt)} · ${e.txRef}`}
                        amountText={`${e.direction === "CREDIT" ? "+" : "-"}${formatINR(e.amount)}`}
                      />
                    ))}
                  </GroupedListSection>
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
          </>
        ) : null}
      </div>

      {/* Export Action Sheet */}
      <BottomSheet
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export Statement"
        subtitle="Download your complete financial record"
      >
        {statement?.tenant?._id && (
          <div className="space-y-2.5">
            <a
              href={`/api/tenants/${statement.tenant._id}/statement?format=html`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setExportOpen(false)}
              className="tap-press flex min-h-[54px] w-full items-center gap-3 rounded-2xl bg-primary px-4 text-sm font-bold text-primary-foreground"
            >
              <Printer className="h-5 w-5" aria-hidden="true" />
              <span>Printable / PDF Statement</span>
            </a>
            <a
              href={`/api/tenants/${statement.tenant._id}/statement?format=csv`}
              onClick={() => setExportOpen(false)}
              className="tap-press flex min-h-[54px] w-full items-center gap-3 rounded-2xl border border-border bg-surface px-4 text-sm font-bold text-foreground hover:bg-muted"
            >
              <Download className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>Export CSV Spreadsheet</span>
            </a>
          </div>
        )}
      </BottomSheet>
    </PullToRefresh>
  );
}
