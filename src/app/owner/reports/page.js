"use client";

import { useCallback, useEffect, useState } from "react";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/keyframery/card";
import { Chart } from "@/components/keyframery/chart";
import { Stat, StatComparison, StatIcon, StatLabel, StatValue } from "@/components/keyframery/stat";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/keyframery/table";
import { Toolbar, ToolbarLink } from "@/components/keyframery/toolbar";
import { Download, IndianRupee, ShieldAlert, TrendingDown, Wallet } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { AppMeter, AppPagination, Card, EmptyState, ErrorState, SelectField, SkeletonCard, StatusPill } from "@/components/ui/Primitives.jsx";
import { formatDateDDMMMYYYY, formatINR, getCurrentMonthIst } from "@/lib/clientFormat.js";

const PAGE_SIZE = 8;

export default function OwnerReportsPage() {
  const { showToast } = useToast();
  const [billingMonth, setBillingMonth] = useState(getCurrentMonthIst());
  const [buildings, setBuildings] = useState([]);
  const [buildingFilter, setBuildingFilter] = useState("ALL");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    apiFetch("/api/buildings")
      .then((res) => setBuildings(res.buildings || []))
      .catch(() => {});
  }, []);

  const loadReport = useCallback((signal) => {
    setLoading(true);
    setLoadError(null);
    const qs = buildingFilter !== "ALL" ? `&buildingId=${buildingFilter}` : "";
    apiFetch(`/api/reports?billingMonth=${billingMonth}${qs}`, { signal })
      .then((res) => {
        setReport(res);
        setPage(1);
      })
      .catch((err) => {
        if (err?.errorCode === "ABORTED") return;
        setLoadError(err.message || "Could not load report.");
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  }, [billingMonth, buildingFilter]);

  useEffect(() => {
    const controller = new AbortController();
    loadReport(controller.signal);
    return () => controller.abort();
  }, [loadReport]);

  const ownerCol = report?.collections?.find((c) => c._id === "OWNER_UPI")?.total || 0;
  const wardenCol = report?.collections?.find((c) => c._id === "WARDEN_CASH")?.total || 0;

  const outList = report?.outstandingList || [];
  const pageCount = Math.max(1, Math.ceil(outList.length / PAGE_SIZE));
  const pagedOut = outList.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const summaryChartData = report
    ? [
        { metric: "Owner UPI", amount: Math.round(ownerCol / 100) },
        { metric: "Warden Cash", amount: Math.round(wardenCol / 100) },
        { metric: "Outstanding", amount: Math.round((report.totalOutstanding || 0) / 100) },
        { metric: "Expenses", amount: Math.round((report.totalExpensesApproved || 0) / 100) },
      ]
    : [];

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Management Reports & Excel Export"
          description="Monthly collections, outstanding dues, deposit liabilities, occupancy, and 4-sheet XLSX workbook."
          actions={
            <Toolbar aria-label="Report filters and export" className="flex flex-wrap items-center gap-2">
              {buildings.length > 1 && (
                <div className="w-44">
                  <SelectField
                    id="rep-building-filter"
                    name="buildingFilter"
                    aria-label="Filter report by building"
                    value={buildingFilter}
                    onValueChange={(v) => setBuildingFilter(v || "ALL")}
                    items={[
                      { value: "ALL", label: "All Buildings" },
                      ...buildings.map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` })),
                    ]}
                  />
                </div>
              )}
              <input
                type="month"
                aria-label="Filter report month"
                value={billingMonth}
                onChange={(e) => setBillingMonth(e.target.value)}
                className="min-h-[42px] rounded-xl border border-input bg-surface px-3 text-sm font-semibold text-foreground"
              />
              <ToolbarLink
                href={`/api/reports?billingMonth=${billingMonth}&format=xlsx${buildingFilter !== "ALL" ? `&buildingId=${encodeURIComponent(buildingFilter)}` : ""}`}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export 4-Sheet Excel
              </ToolbarLink>
            </Toolbar>
          }
        />

        {loading ? (
          <SkeletonCard lines={6} />
        ) : loadError ? (
          <ErrorState title="Could not load report" message={loadError} onRetry={() => loadReport()} />
        ) : report ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat tone="positive" className="min-w-0">
                <StatLabel>Verified Collections</StatLabel>
                <StatIcon><IndianRupee aria-hidden="true" /></StatIcon>
                <StatValue className="tabular-nums text-success">{formatINR(ownerCol + wardenCol)}</StatValue>
                <StatComparison className="tabular-nums">
                  Owner {formatINR(ownerCol)} · Warden {formatINR(wardenCol)}
                </StatComparison>
              </Stat>
              <Stat tone={report.totalOutstanding > 0 ? "negative" : "positive"}>
                <StatLabel>Outstanding Rent</StatLabel>
                <StatIcon><TrendingDown aria-hidden="true" /></StatIcon>
                <StatValue className="tabular-nums text-danger">{formatINR(report.totalOutstanding)}</StatValue>
                <StatComparison className="tabular-nums">{outList.length} pending tenants</StatComparison>
              </Stat>
              <Stat>
                <StatLabel>Approved Expenses</StatLabel>
                <StatIcon><Wallet aria-hidden="true" /></StatIcon>
                <StatValue className="tabular-nums">{formatINR(report.totalExpensesApproved)}</StatValue>
                <StatComparison className="tabular-nums">
                  Warden Cash: {formatINR(report.wardenCash?.cashPosition || 0)}
                </StatComparison>
              </Stat>
              <Stat>
                <StatLabel>Security Deposit Liability</StatLabel>
                <StatIcon><ShieldAlert aria-hidden="true" /></StatIcon>
                <StatValue className="tabular-nums">{formatINR(report.depositLiabilities)}</StatValue>
                <StatComparison className="tabular-nums">
                  Across {report.depositHoldersCount} active tenants
                </StatComparison>
              </Stat>
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              <Card className="p-0 lg:col-span-7">
                <CardHeader className="pb-2">
                  <CardTitle>Monthly Financial Summary</CardTitle>
                  <CardDescription>Collections, dues &amp; expenses for {billingMonth}</CardDescription>
                </CardHeader>
                <CardContent>
                  <Chart
                    type="bar"
                    data={summaryChartData}
                    config={{ amount: { label: "Amount (₹)", color: "#4F46E5" } }}
                    categoryKey="metric"
                    formatValue={(v) => `₹${Number(v || 0).toLocaleString("en-IN")}`}
                    className="h-56"
                    aria-label="Monthly report financial summary chart"
                  />
                </CardContent>
              </Card>

              <Card className="space-y-4 lg:col-span-5">
                <h2 className="font-display text-sm font-bold text-foreground">
                  Occupancy &amp; Helpdesk Statistics
                </h2>
                <AppMeter
                  label="Bed Occupancy Rate"
                  value={report.occupancy.occupied}
                  max={Math.max(1, report.occupancy.total)}
                  valueText={`${report.occupancy.occupied} / ${report.occupancy.total}`}
                />
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-muted/60 p-3">
                    <span className="text-muted-foreground">Vacant / Reserved</span>
                    <p className="tabular-nums mt-0.5 text-base font-bold text-foreground">
                      {report.occupancy.vacant} / {report.occupancy.reserved}
                    </p>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-3">
                    <span className="text-muted-foreground">Tickets Raised / Resolved</span>
                    <p className="tabular-nums mt-0.5 text-base font-bold text-foreground">
                      {report.ticketStats.total} / {report.ticketStats.resolved}
                    </p>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-3">
                    <span className="text-muted-foreground">Checkouts This Month</span>
                    <p className="tabular-nums mt-0.5 text-base font-bold text-foreground">
                      {report.checkouts.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-3">
                    <span className="text-muted-foreground">Urgent Tickets</span>
                    <p className="tabular-nums mt-0.5 text-base font-bold text-danger">
                      {report.ticketStats.urgent}
                    </p>
                  </div>
                </div>
              </Card>
            </div>

            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-foreground">
                  Outstanding Dues ({billingMonth})
                </h2>
                <span className="tabular-nums text-xs text-muted-foreground">{outList.length} records</span>
              </div>

              {pagedOut.length === 0 ? (
                <EmptyState
                  title="All dues settled"
                  description={`No pending dues for ${billingMonth}.`}
                />
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Tenant</TableHead>
                          <TableHead>Room / Bed</TableHead>
                          <TableHead>Due Date</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Outstanding</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pagedOut.map((s) => (
                          <TableRow key={s._id}>
                            <TableCell className="font-semibold text-foreground">
                              {s.tenantId?.name || "Tenant"}
                            </TableCell>
                            <TableCell className="tabular-nums text-muted-foreground">
                              Room {s.roomNumber} · Bed {s.bedNumber}
                            </TableCell>
                            <TableCell className="tabular-nums text-muted-foreground">
                              {formatDateDDMMMYYYY(s.dueDate)}
                            </TableCell>
                            <TableCell>
                              <StatusPill status={s.status} />
                            </TableCell>
                            <TableCell className="tabular-nums text-right font-bold text-danger">
                              {formatINR(s.outstanding)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Mobile Stacked List */}
                  <div className="divide-y divide-border md:hidden">
                    {pagedOut.map((s) => (
                      <div key={s._id} className="flex items-center justify-between gap-3 py-3 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {s.tenantId?.name || "Tenant"} · Room {s.roomNumber}/{s.bedNumber}
                          </p>
                          <p className="tabular-nums mt-0.5 text-muted-foreground">
                            Due {formatDateDDMMMYYYY(s.dueDate)}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="tabular-nums font-bold text-danger">{formatINR(s.outstanding)}</p>
                          <div className="mt-1"><StatusPill status={s.status} /></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <AppPagination
                page={page}
                pageCount={pageCount}
                onPageChange={setPage}
                ariaLabel="Outstanding dues pagination"
              />
            </Card>
          </>
        ) : null}
      </div>
    </>
  );
}
