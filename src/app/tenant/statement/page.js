"use client";

import { useCallback, useEffect, useState } from "react";
import { Separator } from "@/components/keyframery/separator";
import { Toolbar, ToolbarLink } from "@/components/keyframery/toolbar";
import { Download, Printer, Receipt } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppPagination,
  AppSegmentedControl,
  AppTimeline,
  Card,
  EmptyState,
  ErrorState,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

const PAGE_SIZE = 10;

export default function TenantStatementPage() {
  const { showToast } = useToast();
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState("ALL");

  const loadStatement = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    apiFetch("/api/auth/me")
      .then((me) => apiFetch(`/api/tenants/${me.user._id}/statement`))
      .then(setStatement)
      .catch((err) => setLoadError(err.message || "Could not load your statement."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadStatement();
  }, [loadStatement]);

  const allEntries = statement?.ledgerEntries || [];
  const entries = allEntries.filter((e) => {
    if (typeFilter === "ALL") return true;
    if (typeFilter === "DEPOSIT") return e.type.startsWith("DEPOSIT") || e.type.startsWith("ADVANCE");
    return e.type === typeFilter;
  });
  const pageCount = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const paged = entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Financial Statement"
          description="Complete record of rent, electricity, deposits, and verified payments."
          actions={
            statement?.tenant?._id ? (
              <Toolbar aria-label="Download statement" className="flex gap-2">
                <ToolbarLink
                  href={`/api/tenants/${statement.tenant._id}/statement?format=csv`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  CSV
                </ToolbarLink>
                <ToolbarLink
                  href={`/api/tenants/${statement.tenant._id}/statement?format=html`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary-hover sm:min-h-[40px]"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Download Statement
                </ToolbarLink>
              </Toolbar>
            ) : null
          }
        />

        {loading ? (
          <SkeletonCard lines={5} />
        ) : loadError ? (
          <ErrorState title="Could not load statement" message={loadError} onRetry={loadStatement} />
        ) : statement ? (
          <>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <Card>
                <p className="text-xs text-muted-foreground">Rent + Elec Billed</p>
                <p className="tabular-nums mt-1 font-display text-lg font-bold text-foreground">
                  {formatINR(statement.summary.totalBilled)}
                </p>
              </Card>
              <Card>
                <p className="text-xs text-muted-foreground">Approved Payments</p>
                <p className="tabular-nums mt-1 font-display text-lg font-bold text-success">
                  {formatINR(statement.summary.approvedPaymentsAmount)}
                </p>
              </Card>
              <Card>
                <p className="text-xs text-muted-foreground">Pending Verification</p>
                <p className="tabular-nums mt-1 font-display text-lg font-bold text-warning">
                  {formatINR(statement.summary.pendingClaimsAmount)}
                </p>
              </Card>
              <Card>
                <p className="text-xs text-muted-foreground">Net Outstanding</p>
                <p className="tabular-nums mt-1 font-display text-lg font-bold text-danger">
                  {formatINR(statement.summary.outstandingBalance)}
                </p>
              </Card>
            </div>

            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-foreground">
                  Ledger Timeline
                </h2>
                <span className="tabular-nums text-xs font-semibold text-muted-foreground">
                  Security Deposit Held: {formatINR(statement.summary.netDepositBalance)}
                </span>
              </div>

              <div className="no-scrollbar overflow-x-auto pb-0.5">
                <AppSegmentedControl
                  ariaLabel="Filter ledger entries"
                  value={typeFilter}
                  onValueChange={(v) => {
                    setTypeFilter(v || "ALL");
                    setPage(1);
                  }}
                  options={[
                    { value: "ALL", label: "All" },
                    { value: "RENT_COLLECTION", label: "Rent Paid" },
                    { value: "DEPOSIT", label: "Deposits" },
                    { value: "ADJUSTMENT", label: "Adjustments" },
                  ]}
                />
              </div>

              <Separator className="h-px bg-border" />

              {paged.length === 0 ? (
                <EmptyState
                  icon={Receipt}
                  title="No ledger entries match"
                  description="Try switching the filter or check back after your next payment is verified."
                />
              ) : (
                <AppTimeline
                  ariaLabel="Tenant Ledger Timeline"
                  items={paged.map((e) => ({
                    id: e._id,
                    title: (
                      <span className="inline-flex items-center gap-2">
                        <span className="tabular-nums">{e.txRef}</span>
                        <StatusPill status={e.type} />
                      </span>
                    ),
                    time: formatDateDDMMMYYYY(e.occurredAt),
                    dateTime: e.occurredAt,
                    description: e.description,
                    tone: e.direction === "CREDIT" ? "success" : "primary",
                    trailing: (
                      <span
                        className={`tabular-nums text-sm font-bold ${
                          e.direction === "CREDIT" ? "text-success" : "text-foreground"
                        }`}
                      >
                        {e.direction === "CREDIT" ? "+" : "-"}
                        {formatINR(e.amount)}
                      </span>
                    ),
                  }))}
                />
              )}

              <AppPagination
                page={page}
                pageCount={pageCount}
                onPageChange={setPage}
                ariaLabel="Statement ledger pagination"
              />
            </Card>
          </>
        ) : null}
      </div>
    </>
  );
}
