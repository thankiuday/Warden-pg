"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  MessageCircle,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Chart } from "@/components/keyframery/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/keyframery/table";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { AppMeter } from "@/components/ui/DataDisplay.jsx";
import { SelectField } from "@/components/ui/FormControls.jsx";
import { ReportTip } from "@/components/ui/ReportTip.jsx";
import {
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorState,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  HorizontalChipRail,
  MonthStepper,
  PullToRefresh,
  StickyBottomBar,
} from "@/components/ui/mobile";
import { formatDateDDMMMYYYY, formatINR, getCurrentMonthIst } from "@/lib/clientFormat.js";

const REPORT_TABS = [
  { value: "summary", label: "Summary", dataset: "master" },
  { value: "who_owes", label: "Who Owes", dataset: "rent" },
  { value: "tenants", label: "Tenants", dataset: "tenants" },
  { value: "electricity", label: "Main Elec", dataset: "building_electricity" },
  { value: "rent", label: "Rent", dataset: "rent" },
  { value: "ac_bills", label: "AC Bills", dataset: "ac_bills" },
  { value: "expenses", label: "Expenses", dataset: "expenses" },
  { value: "ops", label: "Ops", dataset: "operations" },
  { value: "combined", label: "All (1 Log)", dataset: "combined_flat" },
];

const DOWNLOAD_ITEMS = [
  { key: "master", title: "Combined Master (11 Tabs)", desc: "Executive dashboard + every sheet", primary: true },
  { key: "combined_flat", title: "All Data (1 Single Sheet)", desc: "Filterable unified log with SUBTOTAL" },
  { key: "tenants", title: "Tenants Master", desc: "All fields, deposits & KYC flags" },
  { key: "building_electricity", title: "Building Electricity", desc: "Internal DISCOM bills & proration" },
  { key: "rent", title: "Rent & Who Owes", desc: "Cycles, onboarding + portal claims" },
  { key: "ac_bills", title: "AC Bills (By Tenant)", desc: "Readings, shares & payments log" },
  { key: "expenses", title: "Expenses & Salaries", desc: "Outflows, salaries & settlements" },
  { key: "operations", title: "Checkouts, Tickets & Ops", desc: "Tickets, leaves, leads, assets, visitors" },
];

function KpiTile({ label, value, sub, tone = "", tip }) {
  const toneCls =
    tone === "green"
      ? "text-success"
      : tone === "red"
        ? "text-danger"
        : tone === "amber"
          ? "text-warning"
          : "text-foreground";
  const tile = (
    <div
      className={`min-w-0 rounded-2xl border border-border bg-surface p-3 shadow-xs transition ${
        tip ? "cursor-pointer hover:border-primary/40 hover:shadow-sm" : ""
      }`}
    >
      <p className="truncate text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className={`tabular-nums mt-0.5 truncate text-base font-bold sm:text-lg ${toneCls}`}>
        {value}
      </p>
      {sub ? <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{sub}</p> : null}
    </div>
  );
  if (!tip) return tile;
  return (
    <ReportTip title={tip.title || label} shows={tip.shows} means={tip.means} className="block min-w-0">
      {tile}
    </ReportTip>
  );
}

export default function OwnerReportsPage() {
  const [activeTab, setActiveTab] = useState("summary");
  const [exportRange, setExportRange] = useState("all");
  const [billingMonth, setBillingMonth] = useState(getCurrentMonthIst());
  const [rangeStart, setRangeStart] = useState(() => {
    const [y, m] = getCurrentMonthIst().split("-").map(Number);
    return m >= 4 ? `${y}-04` : `${y - 1}-04`;
  });
  const [rangeEnd, setRangeEnd] = useState(getCurrentMonthIst());
  const [buildingFilter, setBuildingFilter] = useState("ALL");

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [downloadsOpen, setDownloadsOpen] = useState(false);

  const buildQueryString = useCallback(
    (extra = {}) => {
      const params = new URLSearchParams({
        range: exportRange,
        billingMonth,
        ...extra,
      });
      if (exportRange === "custom") {
        params.set("startMonth", rangeStart);
        params.set("endMonth", rangeEnd >= rangeStart ? rangeEnd : rangeStart);
      }
      if (buildingFilter !== "ALL") params.set("buildingId", buildingFilter);
      return params.toString();
    },
    [exportRange, billingMonth, rangeStart, rangeEnd, buildingFilter]
  );

  const buildExportHref = (dataset) => `/api/reports?${buildQueryString({ format: "xlsx", dataset })}`;

  const loadData = useCallback(
    async (signal) => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await apiFetch(`/api/reports/view?${buildQueryString()}`, { signal });
        setData(res);
      } catch (err) {
        if (err?.errorCode === "ABORTED") return;
        setLoadError(err.message || "Could not load reports.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [buildQueryString]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const activeTabMeta = REPORT_TABS.find((t) => t.value === activeTab) || REPORT_TABS[0];
  const s = data?.summary;

  const healthMeta =
    s?.healthLabel === "HEALTHY"
      ? { label: "HEALTHY", bg: "border-success/30 bg-success-soft text-success", icon: TrendingUp }
      : s?.healthLabel === "CRITICAL"
        ? { label: "CRITICAL", bg: "border-danger/30 bg-danger-soft text-danger", icon: AlertTriangle }
        : { label: "NEEDS ATTENTION", bg: "border-warning/30 bg-warning-soft text-warning", icon: TrendingDown };

  const chartData = s
    ? [
        { metric: "Rent In", amount: Math.round(s.rentCollectedPaise / 100) },
        { metric: "AC In", amount: Math.round(s.acCollectedPaise / 100) },
        { metric: "Due", amount: Math.round((s.rentOutstandingPaise + s.acPendingPaise) / 100) },
        { metric: "Outflow", amount: Math.round(s.totalOutflowPaise / 100) },
      ]
    : [];

  return (
    <PullToRefresh onRefresh={() => loadData()}>
      <div className="min-w-0 space-y-3.5 pb-20 lg:pb-6">
        <PageHeader
          title="Reports & Excel Center"
          description="View every business report live in the app or download formatted Excel sheets."
          hideActionsOnMobile
          actions={
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDownloadsOpen(true)}>
                <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" />
                All Downloads (8)
              </Button>
              <a
                href={buildExportHref(activeTabMeta.dataset)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary-hover"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download {activeTabMeta.label} .xlsx
              </a>
            </div>
          }
        />

        {/* Compact Mobile-First Filter Bar */}
        <div className="space-y-2 rounded-2xl border border-border bg-surface p-2.5 shadow-xs sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:space-y-0">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/70 p-1 sm:w-auto">
            {[
              { key: "all", label: "All Time" },
              { key: "month", label: "Month" },
              { key: "custom", label: "Custom" },
            ].map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setExportRange(opt.key)}
                className={`tap-press min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                  exportRange === opt.key
                    ? "bg-surface text-foreground shadow-xs ring-1 ring-border/70"
                    : "text-muted-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {exportRange === "month" ? (
              <MonthStepper value={billingMonth} onChange={setBillingMonth} />
            ) : null}
            {exportRange === "custom" ? (
              <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
                <input
                  type="month"
                  aria-label="Start month"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  className="min-h-[36px] rounded-xl border border-border bg-background px-2.5 text-xs text-foreground"
                />
                <input
                  type="month"
                  aria-label="End month"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  className="min-h-[36px] rounded-xl border border-border bg-background px-2.5 text-xs text-foreground"
                />
              </div>
            ) : null}
            {(data?.buildings?.length || 0) > 1 ? (
              <div className="min-w-[130px] flex-1 sm:flex-initial">
                <SelectField
                  id="rep-bld"
                  aria-label="Building filter"
                  value={buildingFilter}
                  onValueChange={(v) => setBuildingFilter(v || "ALL")}
                  items={[
                    { value: "ALL", label: "All Buildings" },
                    ...data.buildings.map((b) => ({ value: b._id, label: b.code || b.name })),
                  ]}
                />
              </div>
            ) : null}
          </div>
        </div>

        {/* Sticky Scrollable Report Tabs */}
        <HorizontalChipRail
          sticky
          ariaLabel="Report sections"
          value={activeTab}
          onChange={setActiveTab}
          options={REPORT_TABS.map((t) => ({
            value: t.value,
            label: t.label,
            count:
              t.value === "who_owes" && data?.whoOwes?.length
                ? data.whoOwes.length
                : t.value === "tenants" && data?.tenants?.length
                  ? data.tenants.length
                  : undefined,
          }))}
        />

        {/* Inline Current-Tab Download Strip (Desktop hidden, clean on mobile) */}
        <div className="flex items-center justify-between gap-2 px-0.5 lg:hidden">
          <span className="truncate text-[11px] font-medium text-muted-foreground">
            {data?.scopeLabel || "Loading…"} · {data?.selectedBuildingName || "All Buildings"}
          </span>
          <a
            href={buildExportHref(activeTabMeta.dataset)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary-soft px-2.5 py-1.5 text-[11px] font-bold text-primary"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            .xlsx
          </a>
        </div>

        {loading ? (
          <SkeletonCard lines={6} />
        ) : loadError ? (
          <ErrorState title="Could not load report" message={loadError} onRetry={() => loadData()} />
        ) : data ? (
          <>
            {/* ═══════════ TAB 1: BUSINESS SUMMARY ═══════════ */}
            {activeTab === "summary" && s ? (
              <div className="space-y-3.5">
                {/* Compact Health Verdict Banner */}
                <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 ${healthMeta.bg}`}>
                  <ReportTip
                    title="Business Health Status"
                    shows="Overall health based on bed occupancy and cash profit (Healthy: 80%+ beds full and profit ≥ ₹0; Critical: below 50% full)."
                    means="Tells you at a glance if your PG is running smoothly or needs more tenants / tighter spending."
                    showIcon
                  >
                    <div className="flex items-center gap-2">
                      <healthMeta.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="text-xs font-bold">
                        Business Health: {healthMeta.label.replace("_", " ")}
                      </span>
                    </div>
                  </ReportTip>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                    <ReportTip
                      title="Occupancy %"
                      shows="Percentage of total beds currently occupied by active tenants."
                      means="Higher is better. Empty beds earn ₹0 rent while fixed bills keep running."
                    >
                      <span className="tabular-nums underline decoration-dotted underline-offset-2">{s.occupancyPct}% Occ</span>
                    </ReportTip>
                    <span aria-hidden="true">·</span>
                    <ReportTip
                      title="Monthly Vacancy Loss"
                      shows="Full potential rent of all beds minus the monthly rent of active tenants."
                      means="Money you miss out on every month from empty beds or discounts. Fill vacant beds to recover this."
                    >
                      <span className="tabular-nums underline decoration-dotted underline-offset-2">
                        Vacancy Loss {formatINR(s.vacancyLossMonthlyPaise)}/mo
                      </span>
                    </ReportTip>
                  </div>
                </div>

                {/* Tight 2-col Mobile / 4-col Desktop KPI Grid */}
                <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                  <KpiTile
                    label="True Cash Profit"
                    value={formatINR(s.cashProfitPaise)}
                    sub={`Projected: ${formatINR(s.projectedProfitPaise)}`}
                    tone={s.cashProfitPaise >= 0 ? "green" : "red"}
                    tip={{
                      title: "True Cash Profit",
                      shows: "Actual money received (Rent + AC bills) minus all outflows (Main electricity bills + Approved expenses + Staff salaries). Deposits are NOT counted as profit.",
                      means: "Positive means you actually kept cash after bills; negative means outflows exceeded collections in this range. 'Projected' adds unpaid rent & AC dues.",
                    }}
                  />
                  <KpiTile
                    label="Rent Collected"
                    value={formatINR(s.rentCollectedPaise)}
                    sub={`Billed ${formatINR(s.rentBilledPaise)}`}
                    tone="green"
                    tip={{
                      title: "Rent Collected",
                      shows: "Verified rent payments received in the selected period (portal UPI proofs, direct cash, and onboarding payments) from the ledger.",
                      means: "Compare this with 'Billed' to see how much of your expected rent has actually reached your pocket.",
                    }}
                  />
                  <KpiTile
                    label="Pending to Collect"
                    value={formatINR(s.rentOutstandingPaise + s.acPendingPaise)}
                    sub={`Rent ${formatINR(s.rentOutstandingPaise)} · AC ${formatINR(s.acPendingPaise)}`}
                    tone={s.rentOutstandingPaise + s.acPendingPaise > 0 ? "red" : "green"}
                    tip={{
                      title: "Pending to Collect",
                      shows: "Unpaid rent from open cycles plus unpaid or unapproved AC room electricity bills.",
                      means: "This is money tenants still owe you. Check the 'Who Owes' tab to follow up or verify submitted screenshots.",
                    }}
                  />
                  <KpiTile
                    label="Deposits Held"
                    value={formatINR(s.depositsHeldPaise)}
                    sub="Refundable liability"
                    tip={{
                      title: "Security Deposits Held",
                      shows: "Total security deposit balance currently held for active tenants (reconciled from the deposit ledger).",
                      means: "This money is NOT income or profit — you may have to refund it when tenants leave.",
                    }}
                  />
                </div>

                <div className="grid gap-3.5 lg:grid-cols-12">
                  <Card className="p-3.5 lg:col-span-7">
                    <ReportTip
                      title="Cash Flow Snapshot"
                      shows="Side-by-side totals of Rent collected, AC electricity collected, total Due (Rent + AC), and total Outflow (Electricity + Expenses + Salaries)."
                      means="Quick visual check: if 'Outflow' or 'Due' bars are taller than 'Rent In', profit or collections need attention."
                      showIcon
                    >
                      <h2 className="text-sm font-bold text-foreground">Cash Flow Snapshot</h2>
                    </ReportTip>
                    <p className="mb-2 text-[11px] text-muted-foreground">{data.scopeLabel}</p>
                    <Chart
                      type="bar"
                      data={chartData}
                      config={{ amount: { label: "Amount (₹)", color: "#4F46E5" } }}
                      categoryKey="metric"
                      formatValue={(v) => `₹${Number(v || 0).toLocaleString("en-IN")}`}
                      className="h-48 sm:h-56"
                      aria-label="Cash flow snapshot chart"
                    />
                  </Card>

                  <Card className="space-y-3 p-3.5 lg:col-span-5">
                    <h2 className="text-sm font-bold text-foreground">Occupancy &amp; Growth</h2>
                    <ReportTip
                      title="Bed Occupancy"
                      shows="Occupied beds out of total beds configured in the selected building(s)."
                      means="Aim for 80%+ occupancy to comfortably cover fixed costs like electricity, staff, and maintenance."
                      className="block"
                    >
                      <AppMeter
                        label="Bed Occupancy"
                        value={s.occupiedBeds}
                        max={Math.max(1, s.totalBeds)}
                        valueText={`${s.occupiedBeds}/${s.totalBeds} (${s.occupancyPct}%)`}
                      />
                    </ReportTip>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <ReportTip
                        title="Full Potential / mo"
                        shows="Sum of base monthly rent across all beds if 100% of beds were filled at list price."
                        means="Your maximum monthly rent earning capacity without raising rents."
                        className="block"
                      >
                        <div className="rounded-xl bg-muted/60 p-2.5 transition hover:bg-muted">
                          <span className="text-[10px] text-muted-foreground">Full Potential / mo</span>
                          <p className="tabular-nums font-bold">{formatINR(s.potentialMonthlyRentPaise)}</p>
                        </div>
                      </ReportTip>
                      <ReportTip
                        title="Vacancy Loss / mo"
                        shows="Difference between Full Potential rent and the actual monthly rent of currently active tenants."
                        means="Revenue lost every month from empty beds or rent discounts."
                        className="block"
                      >
                        <div className="rounded-xl bg-muted/60 p-2.5 transition hover:bg-muted">
                          <span className="text-[10px] text-muted-foreground">Vacancy Loss / mo</span>
                          <p className="tabular-nums font-bold text-danger">{formatINR(s.vacancyLossMonthlyPaise)}</p>
                        </div>
                      </ReportTip>
                      <ReportTip
                        title="Avg Rent / Bed"
                        shows="Total monthly rent booked across active tenants divided by the number of occupied beds."
                        means="Your average monthly rent earned per filled bed."
                        className="block"
                      >
                        <div className="rounded-xl bg-muted/60 p-2.5 transition hover:bg-muted">
                          <span className="text-[10px] text-muted-foreground">Avg Rent / Bed</span>
                          <p className="tabular-nums font-bold">{formatINR(s.avgRentPerBedPaise)}</p>
                        </div>
                      </ReportTip>
                      <ReportTip
                        title="Break-Even Beds"
                        shows="Average monthly outflow (electricity + expenses + salaries across months in range) divided by average rent per bed."
                        means="Approximate number of filled beds needed each month just to cover recurring costs."
                        className="block"
                      >
                        <div className="rounded-xl bg-muted/60 p-2.5 transition hover:bg-muted">
                          <span className="text-[10px] text-muted-foreground">Break-Even Beds</span>
                          <p className="tabular-nums font-bold">{s.breakEvenBeds} bed(s)</p>
                        </div>
                      </ReportTip>
                      <ReportTip
                        title="AC Collected"
                        shows="Total verified AC room electricity bill payments approved in this period."
                        means="Money recovered from AC room tenants toward your electricity bill."
                        className="block"
                      >
                        <div className="rounded-xl bg-muted/60 p-2.5 transition hover:bg-muted">
                          <span className="text-[10px] text-muted-foreground">AC Collected</span>
                          <p className="tabular-nums font-bold text-success">{formatINR(s.acCollectedPaise)}</p>
                        </div>
                      </ReportTip>
                      <ReportTip
                        title="PG Absorbed Electricity"
                        shows="Total main building DISCOM electricity bills minus AC room payments collected."
                        means="The electricity cost your PG pays out of pocket (common areas, non-AC rooms, and unpaid AC bills). Negative means AC collections exceeded the DISCOM bill."
                        className="block"
                      >
                        <div className="rounded-xl bg-muted/60 p-2.5 transition hover:bg-muted">
                          <span className="text-[10px] text-muted-foreground">PG Absorbed Elec</span>
                          <p className="tabular-nums font-bold text-warning">{formatINR(s.pgAbsorbedPaise)}</p>
                        </div>
                      </ReportTip>
                    </div>
                  </Card>
                </div>

                {/* Action Needed Strip */}
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {[
                    {
                      label: "Rent Proofs",
                      val: s.pendingRentClaims,
                      shows: "Rent payment screenshots uploaded by tenants waiting for verification.",
                      means: "Verify them in Billing so dues drop and cash counts properly.",
                    },
                    {
                      label: "AC Proofs",
                      val: s.pendingAcPayments,
                      shows: "AC electricity bill payment proofs waiting for owner review.",
                      means: "Approve or reject them in Electricity → AC Payments.",
                    },
                    {
                      label: "Unpaid DISCOM",
                      val: s.unpaidUtilityBills,
                      shows: "Main building electricity bills logged as not yet paid.",
                      means: "Pay and mark them paid to avoid power disconnection or late fees.",
                    },
                    {
                      label: "Missing KYC",
                      val: s.missingKycCount,
                      shows: "Active tenants who do not have a masked KYC ID saved.",
                      means: "Collect ID proof for safety and police verification compliance.",
                    },
                    {
                      label: "Open Tickets",
                      val: s.openTickets,
                      shows: "Resident complaints currently Open, In Progress, or Reopened.",
                      means: "Resolve them promptly in Helpdesk to keep tenants happy.",
                    },
                    {
                      label: "Leave Notices",
                      val: s.activeLeaveNotices,
                      shows: "Active tenants who gave notice to vacate (Pending or Acknowledged).",
                      means: "Plan bed turnover, inspections, and deposit refunds ahead of time.",
                    },
                  ].map((it) => (
                    <ReportTip key={it.label} title={it.label} shows={it.shows} means={it.means} className="block">
                      <div className="rounded-xl border border-border bg-surface p-2 text-center transition hover:border-primary/40 hover:bg-muted/40">
                        <p className={`tabular-nums text-base font-bold ${it.val > 0 ? "text-warning" : "text-foreground"}`}>
                          {it.val}
                        </p>
                        <p className="truncate text-[10px] text-muted-foreground">{it.label}</p>
                      </div>
                    </ReportTip>
                  ))}
                </div>

                {/* Month-wise Profit Rollup */}
                {data.monthlyRollup?.length > 0 ? (
                  <Card className="p-3.5">
                    <ReportTip
                      title="Month-wise Profit Breakdown"
                      shows="For each month: Rent collected + AC collected minus prorated main electricity, approved expenses, and salaries."
                      means="Shows which months made money and which lost money. Multi-month electricity bills are split evenly across the months they cover."
                      showIcon
                    >
                      <h2 className="mb-2 text-sm font-bold text-foreground">
                        Month-wise Profit (Multi-month elec prorated)
                      </h2>
                    </ReportTip>
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Month</TableHead>
                            <TableHead className="text-right">
                              <ReportTip title="Rent In" shows="Verified rent credited in this billing month." means="Cash collected for rent this month.">
                                <span className="underline decoration-dotted underline-offset-2">Rent In</span>
                              </ReportTip>
                            </TableHead>
                            <TableHead className="text-right">
                              <ReportTip title="AC In" shows="Approved AC room electricity payments for this month." means="Cash recovered from tenants for AC power.">
                                <span className="underline decoration-dotted underline-offset-2">AC In</span>
                              </ReportTip>
                            </TableHead>
                            <TableHead className="text-right">
                              <ReportTip title="Elec (Avg)" shows="Main building electricity bill prorated evenly across the months it covers." means="Your fair monthly electricity cost estimate.">
                                <span className="underline decoration-dotted underline-offset-2">Elec (Avg)</span>
                              </ReportTip>
                            </TableHead>
                            <TableHead className="text-right">
                              <ReportTip title="Exp + Sal" shows="Approved property expenses plus staff salaries/advances for this month." means="Operating costs excluding main electricity.">
                                <span className="underline decoration-dotted underline-offset-2">Exp + Sal</span>
                              </ReportTip>
                            </TableHead>
                            <TableHead className="text-right">
                              <ReportTip title="Net Profit" shows="(Rent In + AC In) minus (Elec Avg + Expenses + Salaries)." means="Green = month earned profit; Red = month ran at a loss.">
                                <span className="underline decoration-dotted underline-offset-2">Net Profit</span>
                              </ReportTip>
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.monthlyRollup.map((m) => (
                            <TableRow key={m.month}>
                              <TableCell className="font-semibold">{m.month}</TableCell>
                              <TableCell className="tabular-nums text-right">
                                <ReportTip title={`Rent In (${m.month})`} shows={`Rent collected in ${m.month}; billed was ${formatINR(m.rentBilledPaise)}.`} means="Higher collected-to-billed ratio means fewer unpaid dues.">
                                  <span>{formatINR(m.rentCollectedPaise)}</span>
                                </ReportTip>
                              </TableCell>
                              <TableCell className="tabular-nums text-right">
                                <ReportTip title={`AC In (${m.month})`} shows="Approved AC electricity payments for this month." means="Helps offset your monthly main electricity bill.">
                                  <span>{formatINR(m.acCollectedPaise)}</span>
                                </ReportTip>
                              </TableCell>
                              <TableCell className="tabular-nums text-right">
                                <ReportTip title={`Main Electricity (${m.month})`} shows="Prorated share of DISCOM bills covering this month." means="Smooths bi-monthly/quarterly bills into a monthly cost.">
                                  <span>{formatINR(m.utilityProratedPaise)}</span>
                                </ReportTip>
                              </TableCell>
                              <TableCell className="tabular-nums text-right">
                                <ReportTip title={`Expenses + Salaries (${m.month})`} shows={`Expenses ${formatINR(m.expensesPaise)} + Salaries ${formatINR(m.salariesPaise)}.`} means="Total operating payouts excluding electricity.">
                                  <span>{formatINR(m.expensesPaise + m.salariesPaise)}</span>
                                </ReportTip>
                              </TableCell>
                              <TableCell className={`tabular-nums text-right font-bold ${m.netProfitPaise >= 0 ? "text-success" : "text-danger"}`}>
                                <ReportTip title={`Net Profit (${m.month})`} shows="Total collected minus prorated electricity, expenses, and salaries." means={m.netProfitPaise >= 0 ? "This month made a profit." : "This month spent more than it collected."}>
                                  <span>{formatINR(m.netProfitPaise)}</span>
                                </ReportTip>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <div className="divide-y divide-border md:hidden">
                      {data.monthlyRollup.map((m) => (
                        <div key={m.month} className="flex items-center justify-between py-2.5 text-xs">
                          <div>
                            <p className="font-bold text-foreground">{m.month}</p>
                            <p className="tabular-nums text-[11px] text-muted-foreground">
                              In {formatINR(m.rentCollectedPaise + m.acCollectedPaise)} · Out {formatINR(m.utilityProratedPaise + m.expensesPaise + m.salariesPaise)}
                            </p>
                          </div>
                          <ReportTip title={`Net Profit (${m.month})`} shows="Collected (Rent + AC) minus Outflow (Prorated Elec + Expenses + Salaries)." means={m.netProfitPaise >= 0 ? "Profitable month." : "Expenses exceeded collections."}>
                            <p className={`tabular-nums font-bold ${m.netProfitPaise >= 0 ? "text-success" : "text-danger"}`}>
                              {formatINR(m.netProfitPaise)}
                            </p>
                          </ReportTip>
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}
              </div>
            ) : null}

            {/* ═══════════ TAB 2: WHO OWES MONEY ═══════════ */}
            {activeTab === "who_owes" ? (
              <Card className="p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <ReportTip
                    title="Who Owes Money"
                    shows="Active tenants who still have unpaid rent or AC electricity bills across all cycles, sorted highest due first."
                    means="Your daily follow-up list. Check 'Review Proof First' rows before sending WhatsApp reminders."
                    showIcon
                  >
                    <h2 className="text-sm font-bold text-foreground">Who Owes Money</h2>
                  </ReportTip>
                  <ReportTip
                    title="Total Pending Receivable"
                    shows="Sum of unpaid rent + unpaid AC bills + AC proofs awaiting verification for active tenants."
                    means="Total amount you should expect to collect once all pending dues and proofs are cleared."
                  >
                    <span className="tabular-nums text-xs font-semibold text-danger underline decoration-dotted underline-offset-2">
                      {formatINR(data.whoOwes.reduce((a, x) => a + x.totalDuePaise, 0))}
                    </span>
                  </ReportTip>
                </div>
                {data.whoOwes.length === 0 ? (
                  <EmptyState title="Everyone is paid up!" description="No active tenants have pending rent or AC dues." />
                ) : (
                  <div className="divide-y divide-border">
                    {data.whoOwes.map((d) => (
                      <div key={d.tenantId} className="flex items-center justify-between gap-3 py-3 text-xs">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate font-bold text-foreground">{d.name}</p>
                            <StatusPill
                              status={
                                d.priority === "REVIEW"
                                  ? "PENDING_PROOF"
                                  : d.priority === "HIGH"
                                    ? "OVERDUE"
                                    : d.priority === "MEDIUM"
                                      ? "PENDING"
                                      : "DUE"
                              }
                            />
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            Room {d.roomNumber}/{d.bedNumber} ·{" "}
                            <ReportTip title="Rent Due" shows="Unpaid balance across open rent cycles for this tenant." means="Rent the tenant still needs to pay.">
                              <span className="underline decoration-dotted">Rent {formatINR(d.rentDuePaise)}</span>
                            </ReportTip>{" "}
                            ·{" "}
                            <ReportTip title="AC Due" shows="Unpaid AC room share plus any AC proof waiting for verification." means="Electricity share owed by this tenant.">
                              <span className="underline decoration-dotted">AC {formatINR(d.acDuePaise)}</span>
                            </ReportTip>
                            {d.pendingProofPaise > 0 ? (
                              <>
                                {" "}·{" "}
                                <ReportTip title="Proof Pending Review" shows="Total amount from uploaded screenshots waiting for you to approve or reject." means="Check this proof before calling the tenant.">
                                  <span className="underline decoration-dotted">Proof pending ({formatINR(d.pendingProofPaise)})</span>
                                </ReportTip>
                              </>
                            ) : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <ReportTip title="Total Due" shows="Rent due + AC due (including AC proofs under review)." means={d.daysOverdue > 0 ? `Overdue by ${d.daysOverdue} day(s). Follow up soon.` : "Not overdue yet."}>
                            <span className="tabular-nums text-sm font-bold text-danger">{formatINR(d.totalDuePaise)}</span>
                          </ReportTip>
                          {d.pendingProofPaise > 0 ? (
                            <span className="rounded-lg bg-info-soft px-2 py-1 text-[10px] font-bold text-info">
                              Review Proof First
                            </span>
                          ) : d.whatsappUrl ? (
                            <a
                              href={d.whatsappUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-success-soft px-2 py-1 text-[10px] font-bold text-success"
                            >
                              <MessageCircle className="h-3 w-3" aria-hidden="true" />
                              WhatsApp
                            </a>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ) : null}

            {/* ═══════════ TAB 3: TENANTS MASTER ═══════════ */}
            {activeTab === "tenants" ? (
              <Card className="p-3.5">
                <h2 className="mb-2 text-sm font-bold text-foreground">
                  Tenants Master ({data.tenants.length})
                </h2>
                {data.tenants.length === 0 ? (
                  <EmptyState title="No tenants found" />
                ) : (
                  <div className="divide-y divide-border">
                    {data.tenants.map((t) => (
                      <div key={t._id} className="space-y-1 py-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate font-bold text-foreground">
                            {t.name} · Room {t.roomNumber}/{t.bedNumber}
                          </p>
                          <StatusPill status={t.status} />
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {t.phone} ·{" "}
                          <ReportTip title="Monthly Rent" shows="Agreed recurring monthly rent for this tenant." means="Base amount billed every cycle.">
                            <span className="underline decoration-dotted">Rent {formatINR(t.monthlyRentPaise)}</span>
                          </ReportTip>{" "}
                          ·{" "}
                          <ReportTip title="Deposit Held" shows="Refundable security deposit balance reconciled from the deposit ledger." means="Money held on behalf of this tenant — not profit.">
                            <span className="underline decoration-dotted">
                              Deposit Held: <strong>{formatINR(t.depositHeldPaise)}</strong> ({t.depositStatus})
                            </span>
                          </ReportTip>
                        </p>
                        <div className="flex flex-wrap gap-1.5 text-[10px]">
                          {t.missingKyc ? (
                            <ReportTip title="KYC Missing" shows="No masked government ID is stored for this tenant." means="Upload ID proof to stay compliant.">
                              <span className="rounded-md bg-danger-soft px-2 py-0.5 font-bold text-danger">KYC Missing</span>
                            </ReportTip>
                          ) : (
                            <ReportTip title="KYC Verified" shows="Masked ID reference saved on file." means="Tenant identity document is recorded.">
                              <span className="rounded-md bg-success-soft px-2 py-0.5 font-bold text-success">KYC {t.kycIdMasked}</span>
                            </ReportTip>
                          )}
                          <ReportTip title="Lifetime Due" shows="Total unpaid rent + unpaid AC bills across all cycles for this tenant." means="Current pending balance to collect.">
                            <span className="rounded-md bg-muted px-2 py-0.5 font-semibold text-muted-foreground">
                              Due: {formatINR(t.rentDuePaise + t.acDuePaise)}
                            </span>
                          </ReportTip>
                          <ReportTip title="Total Rent Paid" shows="Cumulative rent payments recorded across all cycles for this tenant." means="How much rent this tenant has paid so far.">
                            <span className="rounded-md bg-muted px-2 py-0.5 font-semibold text-muted-foreground">
                              Paid: {formatINR(t.totalPaidPaise)}
                            </span>
                          </ReportTip>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ) : null}

            {/* ═══════════ TAB 4: BUILDING ELECTRICITY ═══════════ */}
            {activeTab === "electricity" ? (
              <Card className="p-3.5">
                <h2 className="mb-2 text-sm font-bold text-foreground">Building Electricity (Internal)</h2>
                {data.utilityBills.length === 0 ? (
                  <EmptyState title="No building electricity bills logged" />
                ) : (
                  <div className="divide-y divide-border">
                    {data.utilityBills.map((b) => (
                      <div key={b._id} className="flex items-center justify-between gap-3 py-3 text-xs">
                        <div>
                          <p className="font-bold text-foreground">{b.buildingName} · {b.periodLabel}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {b.coveredMonths} month(s){b.totalUnits ? ` · ${b.totalUnits} units` : ""}{b.paymentRef ? ` · ${b.paymentRef}` : ""}
                          </p>
                        </div>
                        <div className="text-right">
                          <ReportTip title="Main Electricity Bill" shows={`Total DISCOM bill covering ${b.coveredMonths} month(s)${b.totalUnits ? ` for ${b.totalUnits} units` : ""}.`} means="Internal owner expense (hidden from tenants). Spread across covered months in profit reports.">
                            <p className="tabular-nums font-bold">{formatINR(b.billAmountPaise)}</p>
                          </ReportTip>
                          <StatusPill status={b.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ) : null}

            {/* ═══════════ TAB 5: RENT CYCLES & PAYMENTS ═══════════ */}
            {activeTab === "rent" ? (
              <div className="space-y-3">
                <Card className="p-3.5">
                  <h2 className="mb-2 text-sm font-bold text-foreground">
                    Rent Cycles ({data.rentCycles.length})
                  </h2>
                  {data.rentCycles.length === 0 ? (
                    <EmptyState title="No rent cycles in this range" />
                  ) : (
                    <div className="divide-y divide-border">
                      {data.rentCycles.map((rc) => (
                        <div key={rc._id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                          <div>
                            <p className="font-bold text-foreground">{rc.tenantName} · {rc.roomLabel}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {rc.month} · Billed {formatINR(rc.totalAmountPaise)} · Paid {formatINR(rc.paidAmountPaise)}
                            </p>
                          </div>
                          <div className="text-right">
                            <ReportTip title={rc.outstandingPaise > 0 ? "Rent Cycle Outstanding" : "Rent Cycle Paid"} shows={`Billed ${formatINR(rc.totalAmountPaise)} minus Paid ${formatINR(rc.paidAmountPaise)} for ${rc.month}.`} means={rc.outstandingPaise > 0 ? "Amount still unpaid for this billing cycle." : "This cycle is fully paid."}>
                              <p className={`tabular-nums font-bold ${rc.outstandingPaise > 0 ? "text-danger" : "text-success"}`}>
                                {rc.outstandingPaise > 0 ? formatINR(rc.outstandingPaise) : "Paid"}
                              </p>
                            </ReportTip>
                            <StatusPill status={rc.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-3.5">
                  <h2 className="mb-2 text-sm font-bold text-foreground">
                    Rent Payments ({data.rentPayments.length})
                  </h2>
                  {data.rentPayments.length === 0 ? (
                    <EmptyState title="No rent payments recorded" />
                  ) : (
                    <div className="divide-y divide-border">
                      {data.rentPayments.map((p) => (
                        <div key={p._id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                          <div>
                            <p className="font-bold text-foreground">{p.tenantName} · {p.roomLabel}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {formatDateDDMMMYYYY(p.date)} · {p.source}{p.ref ? ` · ${p.ref}` : ""}
                            </p>
                          </div>
                          <div className="text-right">
                            <ReportTip title="Rent Payment Amount" shows={`Payment logged via ${p.source} (${p.status}).`} means={p.status === "APPROVED" ? "Verified and counted in Rent Collected." : p.status === "PENDING" ? "Waiting for staff verification." : "Rejected or reversed — not counted as collected."}>
                              <p className="tabular-nums font-bold text-success">{formatINR(p.amountPaise)}</p>
                            </ReportTip>
                            <StatusPill status={p.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            ) : null}

            {/* ═══════════ TAB 6: AC BILLS ═══════════ */}
            {activeTab === "ac_bills" ? (
              <Card className="p-3.5">
                <h2 className="mb-2 text-sm font-bold text-foreground">
                  AC Room Shares ({data.acShares.length})
                </h2>
                {data.acShares.length === 0 ? (
                  <EmptyState title="No AC electricity bills in this range" />
                ) : (
                  <div className="divide-y divide-border">
                    {data.acShares.map((a, idx) => (
                      <div key={`${a.readingId}-${idx}`} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                        <div>
                          <p className="font-bold text-foreground">
                            {a.tenantName} · Room {a.roomNumber}/{a.bedNumber}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {a.periodLabel} · {a.unitsConsumed}u @ {formatINR(a.ratePerUnitPaise)}
                            {a.roomTotalCount > 1 ? ` · Room ${a.roomPaidCount}/${a.roomTotalCount} paid` : ""}
                            {a.paidByTenantName ? ` · paid by ${a.paidByTenantName}` : ""}
                          </p>
                        </div>
                        <div className="text-right">
                          <ReportTip title="Tenant AC Share" shows={`This tenant's split of Room ${a.roomNumber}'s AC bill (${a.unitsConsumed} units @ ${formatINR(a.ratePerUnitPaise)}/unit).`} means={`Status: ${a.status}. Collected shares offset your main DISCOM electricity bill.`}>
                            <p className="tabular-nums font-bold">{formatINR(a.amountPaise)}</p>
                          </ReportTip>
                          <StatusPill status={a.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ) : null}

            {/* ═══════════ TAB 7: EXPENSES & SALARIES ═══════════ */}
            {activeTab === "expenses" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <KpiTile
                    label="Expenses"
                    value={formatINR(s?.expensesApprovedPaise || 0)}
                    tip={{
                      title: "Approved Expenses",
                      shows: "Total of all property expenses approved in the selected range (excludes pending/rejected entries).",
                      means: "Operating money spent on repairs, groceries, cleaning, etc.",
                    }}
                  />
                  <KpiTile
                    label="Salaries"
                    value={formatINR(s?.salariesTotalPaise || 0)}
                    tip={{
                      title: "Staff Salaries & Advances",
                      shows: "Total salary payments and advances recorded for staff in the selected range.",
                      means: "Direct outflow counted against your cash profit.",
                    }}
                  />
                  <KpiTile
                    label="Main Elec"
                    value={formatINR(s?.utilityTotalPaise || 0)}
                    tone="amber"
                    tip={{
                      title: "Main Building Electricity",
                      shows: "Total DISCOM bills logged for the building(s) in this range (paid + unpaid).",
                      means: "Full electricity bill amount — compare with AC Collected to see PG absorbed cost.",
                    }}
                  />
                </div>
                <Card className="p-3.5">
                  <h2 className="mb-2 text-sm font-bold text-foreground">Expenses &amp; Salaries</h2>
                  {data.expenses.length === 0 && data.salaries.length === 0 ? (
                    <EmptyState
                      title="No expenses or salaries recorded"
                      description={`Main building electricity (${formatINR(s?.utilityTotalPaise || 0)}) is tracked under Main Elec.`}
                    />
                  ) : (
                    <div className="divide-y divide-border">
                      {data.expenses.map((e) => (
                        <div key={e._id} className="flex items-center justify-between py-2.5 text-xs">
                          <div>
                            <p className="font-bold text-foreground">{e.category} · {e.month}</p>
                            <p className="text-[11px] text-muted-foreground">{e.note}</p>
                          </div>
                          <ReportTip title="Expense Entry" shows={`Paid from ${e.paidFrom}. Approval status: ${e.approvalStatus}.`} means={e.approvalStatus === "APPROVED" ? "Included in Expenses total and profit calculation." : "Not yet included in Approved Expenses total."}>
                            <span className="tabular-nums font-bold text-danger">{formatINR(e.amountPaise)}</span>
                          </ReportTip>
                        </div>
                      ))}
                      {data.salaries.map((sal) => (
                        <div key={sal._id} className="flex items-center justify-between py-2.5 text-xs">
                          <div>
                            <p className="font-bold text-foreground">{sal.staffName} ({sal.staffRole})</p>
                            <p className="text-[11px] text-muted-foreground">{sal.month} · {sal.type} · {sal.paymentMode}</p>
                          </div>
                          <ReportTip title="Salary Payout" shows={`${sal.type} paid via ${sal.paymentMode} for ${sal.month}.`} means="Counted as an operating outflow in Cash Profit.">
                            <span className="tabular-nums font-bold text-danger">{formatINR(sal.amountPaise)}</span>
                          </ReportTip>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            ) : null}

            {/* ═══════════ TAB 8: OPS ═══════════ */}
            {activeTab === "ops" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <KpiTile label="Checkouts" value={data.checkouts.length} tip={{ title: "Checkouts", shows: "Tenants who completed move-out in the selected period.", means: "Shows resident turnover and refund settlements processed." }} />
                  <KpiTile label="Tickets" value={data.tickets.length} tip={{ title: "Helpdesk Tickets", shows: "Total maintenance/complaint tickets raised in this period.", means: "High count in one category hints at recurring property issues." }} />
                  <KpiTile label="Leave Notices" value={data.leaveNotices.length} tip={{ title: "Leave Notices", shows: "Move-out notices submitted by tenants in this period.", means: "Helps you forecast upcoming vacant beds." }} />
                  <KpiTile label="Leads" value={data.leads.length} tip={{ title: "Enquiries / Leads", shows: "Prospective tenant enquiries logged (all time for selected building).", means: "Your pipeline to fill vacant beds quickly." }} />
                  <KpiTile label="Maintenance" value={data.assets.length} tip={{ title: "Asset Maintenance", shows: "Scheduled asset servicing items (AC, RO, geyser, etc.).", means: "Track upcoming preventive maintenance to avoid costly breakdowns." }} />
                  <KpiTile label="Visitor Logs" value={data.visitorLogs.length} tip={{ title: "Visitor Logs", shows: "Guest visits and overnight leave logs in the selected period.", means: "Safety and entry tracking record." }} />
                  <KpiTile label="Checklists" value={data.checklists.length} tip={{ title: "Room Checklists", shows: "Move-in and move-out room inspection checklists saved.", means: "Protects against damage disputes during deposit refund." }} />
                  <KpiTile label="Meal Skips" value={data.mealSkips.length} tip={{ title: "Meal Skips", shows: "Meals marked skipped by tenants (latest 500 records).", means: "Helps the kitchen reduce food waste." }} />
                </div>

                {data.tickets.length > 0 ? (
                  <Card className="p-3.5">
                    <h2 className="mb-2 text-sm font-bold text-foreground">Tickets ({data.tickets.length})</h2>
                    <div className="divide-y divide-border">
                      {data.tickets.map((t) => (
                        <div key={t._id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">{t.subject || t.ticketCode}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {t.tenantName} · Room {t.roomNumber}/{t.bedNumber || "-"} · {t.category}
                            </p>
                          </div>
                          <StatusPill status={t.status} />
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}

                {data.checkouts.length > 0 ? (
                  <Card className="p-3.5">
                    <h2 className="mb-2 text-sm font-bold text-foreground">Checkouts ({data.checkouts.length})</h2>
                    <div className="divide-y divide-border">
                      {data.checkouts.map((c) => (
                        <div key={c._id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">{c.tenantId?.name || "Tenant"}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {formatDateDDMMMYYYY(c.checkOutDate)} · Room {c.roomNumber}/{c.bedNumber || "-"}
                            </p>
                          </div>
                          <StatusPill status={c.status} />
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}

                {data.leaveNotices.length > 0 ? (
                  <Card className="p-3.5">
                    <h2 className="mb-2 text-sm font-bold text-foreground">Leave Notices ({data.leaveNotices.length})</h2>
                    <div className="divide-y divide-border">
                      {data.leaveNotices.map((ln) => (
                        <div key={ln._id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">{ln.tenantName || "Tenant"}</p>
                            <p className="text-[11px] text-muted-foreground">
                              Intended checkout: {formatDateDDMMMYYYY(ln.intendedCheckoutDate)}
                            </p>
                          </div>
                          <StatusPill status={ln.status} />
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}

                {data.leads.length > 0 ? (
                  <Card className="p-3.5">
                    <h2 className="mb-2 text-sm font-bold text-foreground">Leads / Enquiries ({data.leads.length})</h2>
                    <div className="divide-y divide-border">
                      {data.leads.map((ld) => (
                        <div key={ld._id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">{ld.name}</p>
                            <p className="text-[11px] text-muted-foreground">{ld.phone}</p>
                          </div>
                          <StatusPill status={ld.status} />
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}

                {data.assets.length > 0 || data.visitorLogs.length > 0 || data.checklists.length > 0 || data.mealSkips.length > 0 ? (
                  <Card className="p-3.5">
                    <h2 className="mb-2 text-sm font-bold text-foreground">Other Operations Logs</h2>
                    <div className="divide-y divide-border">
                      {data.assets.map((a) => (
                        <div key={`a-${a._id}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">{a.title || a.assetName || a.name || "Asset"} · Maintenance</p>
                            <p className="text-[11px] text-muted-foreground">{a.roomNumber || a.location || "-"}</p>
                          </div>
                          <StatusPill status={a.status || "INFO"} />
                        </div>
                      ))}
                      {data.visitorLogs.map((v) => (
                        <div key={`v-${v._id}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">{v.visitorName || "Visitor"} · Visitor Log</p>
                            <p className="text-[11px] text-muted-foreground">{formatDateDDMMMYYYY(v.createdAt)}</p>
                          </div>
                          <StatusPill status={v.status || "INFO"} />
                        </div>
                      ))}
                      {data.checklists.map((cl) => (
                        <div key={`cl-${cl._id}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">Room {cl.roomNumber || "-"} · {cl.type || "Checklist"}</p>
                            <p className="text-[11px] text-muted-foreground">{formatDateDDMMMYYYY(cl.createdAt)}</p>
                          </div>
                          <StatusPill status="COMPLETED" />
                        </div>
                      ))}
                      {data.mealSkips.map((ms) => (
                        <div key={`ms-${ms._id}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">{ms.tenantName || "Tenant"} · Meal Skip</p>
                            <p className="text-[11px] text-muted-foreground">{ms.dateKey} · {ms.mealType || "Meal"}</p>
                          </div>
                          <StatusPill status="INFO" />
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}

                {data.checkouts.length +
                  data.tickets.length +
                  data.leaveNotices.length +
                  data.leads.length +
                  data.assets.length +
                  data.visitorLogs.length +
                  data.checklists.length +
                  data.mealSkips.length ===
                0 ? (
                  <EmptyState title="No operations records in this range" description="Checkouts, tickets, leave notices, leads, and visitor logs will appear here." />
                ) : null}
              </div>
            ) : null}

            {/* ═══════════ TAB 9: ALL DATA (1 LOG) ═══════════ */}
            {activeTab === "combined" ? (
              <Card className="p-3.5">
                <h2 className="mb-2 text-sm font-bold text-foreground">
                  Combined Activity Log ({data.combinedRows.length})
                </h2>
                {data.combinedRows.length === 0 ? (
                  <EmptyState title="No records in selected range" />
                ) : (
                  <div className="divide-y divide-border">
                    {data.combinedRows.map((row, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-foreground">
                            {row.party} <span className="font-normal text-muted-foreground">· {row.type.replace(/_/g, " ")}</span>
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {formatDateDDMMMYYYY(row.date)} · {row.room} · {row.note}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          {row.inflowPaise > 0 ? (
                            <ReportTip title="Money In" shows={`Verified inflow from ${row.type.replace(/_/g, " ")}.`} means="Added to cash received.">
                              <p className="tabular-nums font-bold text-success">+{formatINR(row.inflowPaise)}</p>
                            </ReportTip>
                          ) : row.outflowPaise > 0 ? (
                            <ReportTip title="Money Out" shows={`Verified outflow from ${row.type.replace(/_/g, " ")}.`} means="Subtracted from cash profit.">
                              <p className="tabular-nums font-bold text-danger">-{formatINR(row.outflowPaise)}</p>
                            </ReportTip>
                          ) : row.pendingPaise > 0 ? (
                            <ReportTip title="Pending / Unpaid" shows={`Amount still pending for ${row.type.replace(/_/g, " ")}.`} means="Not yet collected or paid; awaiting action.">
                              <p className="tabular-nums font-bold text-warning">Due {formatINR(row.pendingPaise)}</p>
                            </ReportTip>
                          ) : null}
                          <StatusPill status={row.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ) : null}
          </>
        ) : null}

        {/* Mobile Sticky Dual Action Bar */}
        <StickyBottomBar>
          <div className="grid w-full grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setDownloadsOpen(true)} className="h-11">
              <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" />
              All Exports (8)
            </Button>
            <a
              href={buildExportHref(activeTabMeta.dataset)}
              className="tap-press inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-primary px-3 text-xs font-bold text-primary-foreground shadow-sm"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {activeTabMeta.label} .xlsx
            </a>
          </div>
        </StickyBottomBar>

        {/* All 8 Excel Downloads Sheet */}
        <BottomSheet
          open={downloadsOpen}
          onClose={() => setDownloadsOpen(false)}
          title="Download Excel Reports"
          subtitle={`${data?.scopeLabel || "All Time"} · ${data?.selectedBuildingName || "All Buildings"}`}
        >
          <div className="space-y-2">
            {DOWNLOAD_ITEMS.map((item) => (
              <a
                key={item.key}
                href={buildExportHref(item.key)}
                onClick={() => setDownloadsOpen(false)}
                className={`tap-press flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 ${
                  item.primary
                    ? "border-primary/40 bg-primary-soft/50"
                    : "border-border bg-surface hover:bg-muted"
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">{item.title}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{item.desc}</p>
                </div>
                <Download className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              </a>
            ))}
          </div>
        </BottomSheet>
      </div>
    </PullToRefresh>
  );
}
