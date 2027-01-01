"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/keyframery/badge";
import {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/keyframery/card";
import { Chart } from "@/components/keyframery/chart";
import {
  AlertTriangle,
  BedDouble,
  CheckCheck,
  ChevronRight,
  CreditCard,
  FileBarChart2,
  Lock,
  Settings,
  ShieldCheck,
  Wallet,
  Zap,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { Card, ErrorState, SelectField } from "@/components/ui/Primitives.jsx";
import { ReportTip } from "@/components/ui/ReportTip.jsx";
import {
  CompactEmptyRow,
  GroupedList,
  GroupedListRow,
  HomeSkeleton,
  PullToRefresh,
} from "@/components/ui/mobile";
import { formatINR } from "@/lib/clientFormat.js";

export default function OwnerHomePage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [paySummary, setPaySummary] = useState(null);
  const [buildings, setBuildings] = useState([]);
  const [buildingFilter, setBuildingFilter] = useState("ALL");
  const [chartTab, setChartTab] = useState("cashflow");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(
    async (bId = buildingFilter) => {
      setError("");
      try {
        const qs = bId && bId !== "ALL" ? `?buildingId=${bId}` : "";
        const [res, psRes] = await Promise.all([
          apiFetch(`/api/dashboard${qs}`),
          apiFetch(`/api/tenants/payment-summary${qs}`).catch(() => null),
        ]);
        setData(res);
        setPaySummary(psRes);
      } catch (err) {
        setError(err.message);
        showToast(err.message, "error");
      } finally {
        setLoading(false);
      }
    },
    [buildingFilter, showToast]
  );

  useEffect(() => {
    apiFetch("/api/buildings")
      .then((res) => setBuildings(res.buildings || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    loadDashboard(buildingFilter);
  }, [buildingFilter, loadDashboard]);

  const m = data?.metrics;

  const cashflowChartData = m
    ? [
        { category: "Owner QR", amount: Math.round((m.ownerQrCollected || 0) / 100) },
        { category: "Warden QR", amount: Math.round((m.wardenQrCollected || 0) / 100) },
        { category: "Due (All)", amount: Math.round((m.totalOutstandingRent || 0) / 100) },
        { category: "Outflow", amount: Math.round((m.totalMonthlyOutflow ?? m.totalExpenses ?? 0) / 100) },
      ]
    : [];

  const occupancyChartData = m
    ? [
        { status: "Occupied", beds: m.occupiedBeds || 0 },
        { status: "Vacant", beds: m.vacantBeds || 0 },
        { status: "Reserved", beds: m.reservedBeds || 0 },
      ]
    : [];

  const actionItems = m
    ? [
        {
          key: "claims",
          href: "/owner/billing",
          icon: CheckCheck,
          tint: "bg-warning-soft text-warning",
          title: "Pending Payment Claims",
          subtitle: `Owner QR: ${m.pendingClaimsOwnerCount || 0} · Total awaiting review`,
          count: m.pendingClaimsCount || 0,
        },
        {
          key: "private",
          href: "/owner/helpdesk",
          icon: Lock,
          tint: "bg-primary-soft text-primary",
          title: "Private Escalations",
          subtitle: "Confidential resident messages to Owner",
          count: m.privateEscalationsCount || 0,
        },
        {
          key: "ac-payments",
          href: "/owner/electricity?tab=payments",
          icon: Zap,
          tint: "bg-warning-soft text-warning",
          title: "Pending AC Bill Payments",
          subtitle: "Review tenant AC bill screenshots & UTRs",
          count: m.pendingAcPaymentsCount || 0,
        },
        {
          key: "meters",
          href: "/owner/electricity",
          icon: Zap,
          tint: "bg-warning-soft text-warning",
          title: "AC Readings Awaiting Approval",
          subtitle: `${m.flaggedMetersCount || 0} flagged · Review before notifying tenants`,
          count: m.pendingAcReadingsCount ?? m.flaggedMetersCount ?? 0,
        },
        {
          key: "tickets",
          href: "/owner/helpdesk",
          icon: AlertTriangle,
          tint: "bg-danger-soft text-danger",
          title: "Urgent Complaints",
          subtitle: "Safety, power, or water issues",
          count: m.urgentTicketsCount || 0,
        },
      ]
    : [];

  const activeAlerts = actionItems.filter((a) => a.count > 0);
  const totalAlerts = activeAlerts.reduce((sum, a) => sum + a.count, 0);
  const occPct = m && m.totalBeds > 0 ? Math.round((m.occupiedBeds / m.totalBeds) * 100) : 0;

  return (
    <PullToRefresh onRefresh={() => loadDashboard(buildingFilter)}>
      <div className="min-w-0 space-y-4">
        <PageHeader
          title="Owner Financial Overview"
          hideActionsOnMobile
          badge={
            data?.currentMonth ? (
              <Badge variant="secondary" className="tabular-nums">
                {data.currentMonth}
              </Badge>
            ) : null
          }
          description="Real-time rent collections, outstanding dues, occupancy distribution, and operational alerts."
          actions={
            <div className="flex items-center gap-2">
              {buildings.length > 1 && (
                <div className="w-48">
                  <SelectField
                    id="dash-building-filter"
                    name="buildingFilter"
                    aria-label="Filter dashboard by building"
                    value={buildingFilter}
                    onValueChange={(v) => setBuildingFilter(v || "ALL")}
                    items={[
                      { value: "ALL", label: `All Buildings (${buildings.length})` },
                      ...buildings.map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` })),
                    ]}
                  />
                </div>
              )}
              <Link
                href={
                  buildingFilter !== "ALL"
                    ? `/owner/reports?buildingId=${encodeURIComponent(buildingFilter)}`
                    : "/owner/reports"
                }
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary-hover"
              >
                <FileBarChart2 className="h-4 w-4" aria-hidden="true" />
                Reports &amp; Excel
              </Link>
            </div>
          }
        />

        {/* Mobile Building Switcher Chip */}
        {buildings.length > 1 && (
          <div className="lg:hidden">
            <SelectField
              id="dash-building-filter-mobile"
              name="buildingFilterMobile"
              aria-label="Filter by building"
              value={buildingFilter}
              onValueChange={(v) => setBuildingFilter(v || "ALL")}
              items={[
                { value: "ALL", label: `All Buildings (${buildings.length})` },
                ...buildings.map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` })),
              ]}
            />
          </div>
        )}

        {loading ? (
          <HomeSkeleton />
        ) : error ? (
          <ErrorState message={error} onRetry={() => loadDashboard(buildingFilter)} />
        ) : m ? (
          <>
            {/* Executive Revenue Hero Card (Razorpay / Stripe Mobile style) */}
            <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 p-4 text-white shadow-elevated sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <ReportTip
                    title="Collected This Month"
                    shows="Total verified rent and AC electricity payments credited in the current billing month."
                    means="Actual cash/UPI inflow this month before subtracting expenses."
                    showIcon
                    iconClassName="text-indigo-200"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                      Collected · {data?.currentMonth || "This Month"}
                    </p>
                  </ReportTip>
                  <ReportTip
                    title="Total Collected (This Month)"
                    shows="Sum of rent + AC electricity credited in the current month."
                    means="Check Reports → True Cash Profit to see what remains after expenses, electricity bills, and salaries."
                  >
                    <p className="tabular-nums mt-0.5 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                      {formatINR(m.totalRentCollected)}
                    </p>
                  </ReportTip>
                  <p className="tabular-nums mt-1 text-[11px] text-indigo-200/90">
                    {m.rentCollectedMonth !== undefined
                      ? `Rent ${formatINR(m.rentCollectedMonth)} · AC ${formatINR(m.acCollectedMonth || 0)}`
                      : `Owner ${formatINR(m.ownerQrCollected)} · Warden ${formatINR(m.wardenQrCollected)}`}
                  </p>
                </div>
                <Link
                  href="/owner/reports"
                  className="tap-press inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-white/15 px-3 text-[11px] font-bold text-white hover:bg-white/25"
                >
                  Reports <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-4 grid grid-cols-3 divide-x divide-white/15 rounded-2xl bg-white/10 py-2.5 text-center backdrop-blur-sm">
                <ReportTip
                  title="Total Outstanding Rent"
                  shows="Total unpaid balance across all open rent cycles for active tenants (all months)."
                  means="Money still to be collected. Tap to open Billing and send reminders or verify proofs."
                  className="block"
                >
                  <Link href="/owner/billing" className="tap-press block px-2">
                    <span className="block text-[10px] font-medium text-indigo-200">Due</span>
                    <p className="tabular-nums mt-0.5 text-xs font-bold text-rose-300">
                      {formatINR(m.totalOutstandingRent)}
                    </p>
                  </Link>
                </ReportTip>
                <ReportTip
                  title="Bed Occupancy"
                  shows="Beds currently occupied vs. total beds available across your selected building(s)."
                  means="Shows how full your PG is right now. Higher occupancy means less vacancy loss."
                  className="block"
                >
                  <Link href="/owner/rooms" className="tap-press block px-2">
                    <span className="block text-[10px] font-medium text-indigo-200">Occupied</span>
                    <p className="tabular-nums mt-0.5 text-xs font-bold text-emerald-300">
                      {m.occupiedBeds}/{m.totalBeds} ({occPct}%)
                    </p>
                  </Link>
                </ReportTip>
                <ReportTip
                  title="Warden Cash Position"
                  shows="Net cash held by the warden: collections received minus approved warden-cash expenses and settlements."
                  means="Positive means warden owes this cash to you; negative means you owe reimbursement to the warden."
                  className="block"
                >
                  <Link href="/owner/expenses" className="tap-press block px-2">
                    <span className="block text-[10px] font-medium text-indigo-200">Warden Cash</span>
                    <p className="tabular-nums mt-0.5 text-xs font-bold text-white">
                      {formatINR(m.wardenCashPosition)}
                    </p>
                  </Link>
                </ReportTip>
              </div>
            </div>

            {/* 4-Across Mobile Quick Action Dock */}
            <section aria-label="Quick Operations" className="grid grid-cols-4 gap-2 pt-0.5 lg:hidden">
              {[
                { href: "/owner/billing", label: "Verify", icon: CheckCheck, tint: "bg-success-soft text-success" },
                { href: "/owner/rooms", label: "Beds", icon: BedDouble, tint: "bg-primary-soft text-primary" },
                { href: "/owner/electricity", label: "Meters", icon: Zap, tint: "bg-warning-soft text-warning" },
                { href: "/owner/expenses", label: "Cash", icon: Wallet, tint: "bg-info-soft text-info" },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    className="tap-press flex flex-col items-center gap-1.5 rounded-2xl py-1.5 text-center"
                  >
                    <div className={`flex h-12 w-12 items-center justify-center rounded-2xl shadow-xs ${item.tint}`}>
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-semibold text-foreground">{item.label}</span>
                  </Link>
                );
              })}
            </section>

            {/* Who Paid This Month — Tenant-Wise Quick Card */}
            {paySummary?.summary ? (
              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Who Paid This Month ({paySummary.billingMonth})
                  </h2>
                  <Link
                    href="/owner/billing"
                    className="text-[11px] font-bold text-primary hover:underline"
                  >
                    View all →
                  </Link>
                </div>
                <Card className="space-y-3 p-3.5">
                  <div className="grid grid-cols-4 gap-2 text-center text-xs">
                    <ReportTip
                      title="Fully Paid Tenants"
                      shows="Active tenants with zero pending rent and zero pending AC bills for this month."
                      means="No follow-up needed for these residents."
                      className="block"
                    >
                      <Link href="/owner/billing" className="block rounded-xl bg-success-soft p-2">
                        <p className="tabular-nums text-base font-bold text-success">{paySummary.summary.fullyPaidCount}</p>
                        <p className="text-[10px] font-semibold text-success">Paid</p>
                      </Link>
                    </ReportTip>
                    <ReportTip
                      title="Rent Due Tenants"
                      shows="Active tenants who still have unpaid rent for this month."
                      means="Follow up for payment or check if they uploaded a proof."
                      className="block"
                    >
                      <Link href="/owner/billing" className="block rounded-xl bg-danger-soft p-2">
                        <p className="tabular-nums text-base font-bold text-danger">{paySummary.summary.rentUnpaidCount}</p>
                        <p className="text-[10px] font-semibold text-danger">Rent Due</p>
                      </Link>
                    </ReportTip>
                    <ReportTip
                      title="AC Due Tenants"
                      shows="Active tenants who have an unpaid AC room electricity share."
                      means="Remind them to pay their AC share on the portal."
                      className="block"
                    >
                      <Link href="/owner/billing" className="block rounded-xl bg-warning-soft p-2">
                        <p className="tabular-nums text-base font-bold text-warning">{paySummary.summary.acUnpaidCount}</p>
                        <p className="text-[10px] font-semibold text-warning">AC Due</p>
                      </Link>
                    </ReportTip>
                    <ReportTip
                      title="Proofs In Review"
                      shows="Tenants with submitted rent or AC payment proofs awaiting your approval."
                      means="Verify screenshots & UTRs before sending any payment reminders."
                      className="block"
                    >
                      <Link href="/owner/billing" className="block rounded-xl bg-info-soft p-2">
                        <p className="tabular-nums text-base font-bold text-info">{paySummary.summary.pendingProofCount}</p>
                        <p className="text-[10px] font-semibold text-info">Review</p>
                      </Link>
                    </ReportTip>
                  </div>
                  {(paySummary.tenants || []).length > 0 ? (
                    <div className="divide-y divide-border text-xs">
                      {paySummary.tenants.slice(0, 4).map((t) => (
                        <Link
                          key={t.tenantId}
                          href={`/owner/billing?q=${encodeURIComponent(t.name)}`}
                          className="flex items-center justify-between gap-2 py-2 hover:opacity-80"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">
                              {t.name} <span className="font-normal text-muted-foreground">· {t.roomNumber}/{t.bedNumber}</span>
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              Rent: {t.rent.status === "PAID" ? "Paid" : t.rent.status === "NO_CYCLE" ? "—" : `Due ${formatINR(t.rent.duePaise)}`}
                              {t.ac.status !== "NO_BILL"
                                ? ` · AC: ${t.ac.status === "PAID" ? "Paid" : t.ac.unpaidPaise > 0 ? `Unpaid ${formatINR(t.ac.unpaidPaise)}` : "In Review"}`
                                : ""}
                            </p>
                          </div>
                          <span
                            className={`tabular-nums shrink-0 text-xs font-bold ${
                              t.actionableDuePaise > 0
                                ? "text-danger"
                                : t.pendingProofTotalPaise > 0
                                  ? "text-info"
                                  : "text-success"
                            }`}
                          >
                            {t.actionableDuePaise > 0
                              ? formatINR(t.actionableDuePaise)
                              : t.pendingProofTotalPaise > 0
                                ? "Review"
                                : "Clear"}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </Card>
              </section>
            ) : null}

            {/* Priority Action Queue — surfaced RIGHT BELOW HERO */}
            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Needs Attention
                </h2>
                <Badge variant={totalAlerts > 0 ? "destructive" : "success"} className="tabular-nums">
                  {totalAlerts} pending
                </Badge>
              </div>

              {activeAlerts.length === 0 ? (
                <CompactEmptyRow
                  title="All caught up!"
                  subtitle="No pending claims, escalations, or flagged meters"
                  tone="success"
                />
              ) : (
                <GroupedList>
                  {activeAlerts.map((item) => (
                    <GroupedListRow
                      key={item.key}
                      href={item.href}
                      icon={item.icon}
                      iconTint={item.tint}
                      title={item.title}
                      subtitle={item.subtitle}
                      trailing={
                        <span className="tabular-nums inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-danger px-2 text-xs font-bold text-white">
                          {item.count}
                        </span>
                      }
                    />
                  ))}
                </GroupedList>
              )}
            </section>

            {/* Insights Charts: Tabbed on mobile, side-by-side on desktop */}
            <div className="lg:hidden">
              <div className="mb-2 flex items-center justify-between px-1">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Insights
                </h2>
                <div className="inline-flex rounded-full border border-border bg-muted/70 p-0.5 text-[11px] font-bold">
                  {[
                    { key: "cashflow", label: "Cashflow" },
                    { key: "occupancy", label: "Occupancy" },
                  ].map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setChartTab(t.key)}
                      className={`rounded-full px-3 py-1 transition ${
                        chartTab === t.key ? "bg-surface text-foreground shadow-xs" : "text-muted-foreground"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <Card className="p-3">
                {chartTab === "cashflow" ? (
                  <Chart
                    type="bar"
                    data={cashflowChartData}
                    config={{ amount: { label: "Amount (₹)", color: "#4F46E5" } }}
                    categoryKey="category"
                    formatValue={(v) => `₹${Number(v || 0).toLocaleString("en-IN")}`}
                    className="h-52"
                    aria-label="Monthly financial breakdown chart"
                  />
                ) : (
                  <Chart
                    type="donut"
                    data={occupancyChartData}
                    config={{ beds: { label: "Beds", color: "#059669" } }}
                    categoryKey="status"
                    className="h-52"
                    aria-label="Bed occupancy distribution chart"
                  />
                )}
              </Card>
            </div>

            <div className="hidden gap-4 lg:grid lg:grid-cols-12">
              <Card className="p-0 lg:col-span-7">
                <CardHeader className="pb-2">
                  <CardTitle>Monthly Financial Breakdown</CardTitle>
                  <CardDescription>
                    This month&apos;s verified collections &amp; total outflow (expenses + salaries + prorated electricity) vs. all open dues ({data?.currentMonth})
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Chart
                    type="bar"
                    data={cashflowChartData}
                    config={{ amount: { label: "Amount (₹)", color: "#4F46E5" } }}
                    categoryKey="category"
                    formatValue={(v) => `₹${Number(v || 0).toLocaleString("en-IN")}`}
                    className="h-56"
                    aria-label="Monthly financial breakdown chart"
                  />
                </CardContent>
              </Card>

              <Card className="p-0 lg:col-span-5">
                <CardHeader className="pb-2">
                  <CardTitle>Bed Inventory Status</CardTitle>
                  <CardDescription>Live distribution across {m.totalBeds} total beds</CardDescription>
                </CardHeader>
                <CardContent>
                  <Chart
                    type="donut"
                    data={occupancyChartData}
                    config={{ beds: { label: "Beds", color: "#059669" } }}
                    categoryKey="status"
                    className="h-56"
                    aria-label="Bed occupancy distribution chart"
                  />
                </CardContent>
              </Card>
            </div>

            {/* Desktop Quick Ops Grid */}
            <div className="hidden min-w-0 grid-cols-6 gap-3 lg:grid">
              {[
                { href: "/owner/rooms", label: "Tenants & Beds", icon: BedDouble },
                { href: "/owner/billing", label: "Verify & QR", icon: CreditCard },
                { href: "/owner/electricity", label: "Electricity", icon: Zap },
                { href: "/owner/expenses", label: "Warden Cash", icon: Wallet },
                { href: "/owner/audit", label: "Audit & Backups", icon: ShieldCheck },
                { href: "/owner/settings", label: "PG Settings", icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex min-h-[82px] flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-surface p-3 text-center shadow-card transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-elevated"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft text-primary transition group-hover:bg-primary group-hover:text-white">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-semibold text-foreground">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </>
        ) : null}
      </div>
    </PullToRefresh>
  );
}
