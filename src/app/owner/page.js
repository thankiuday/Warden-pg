"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/keyframery/badge";
import {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/keyframery/card";
import { Chart } from "@/components/keyframery/chart";
import {
  Stat,
  StatComparison,
  StatIcon,
  StatLabel,
  StatValue,
} from "@/components/keyframery/stat";
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  CreditCard,
  FileBarChart2,
  IndianRupee,
  Lock,
  Settings,
  ShieldCheck,
  TrendingDown,
  Wallet,
  Zap,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { AppMeter, Card, ErrorState, LoadingState, SelectField } from "@/components/ui/Primitives.jsx";
import { formatINR } from "@/lib/clientFormat.js";

export default function OwnerHomePage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [buildings, setBuildings] = useState([]);
  const [buildingFilter, setBuildingFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = (bId = buildingFilter) => {
    setLoading(true);
    setError("");
    const qs = bId && bId !== "ALL" ? `?buildingId=${bId}` : "";
    apiFetch(`/api/dashboard${qs}`)
      .then(setData)
      .catch((err) => {
        setError(err.message);
        showToast(err.message, "error");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    apiFetch("/api/buildings")
      .then((res) => setBuildings(res.buildings || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadDashboard(buildingFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildingFilter]);

  const m = data?.metrics;

  const cashflowChartData = m
    ? [
        { category: "Owner QR", amount: Math.round((m.ownerQrCollected || 0) / 100) },
        { category: "Warden QR", amount: Math.round((m.wardenQrCollected || 0) / 100) },
        { category: "Outstanding", amount: Math.round((m.totalOutstandingRent || 0) / 100) },
        { category: "Expenses", amount: Math.round((m.totalExpenses || 0) / 100) },
      ]
    : [];

  const cashflowConfig = {
    amount: { label: "Amount (₹)", color: "#4F46E5" },
  };

  const occupancyChartData = m
    ? [
        { status: "Occupied", beds: m.occupiedBeds || 0 },
        { status: "Vacant", beds: m.vacantBeds || 0 },
        { status: "Reserved", beds: m.reservedBeds || 0 },
      ]
    : [];

  const occupancyConfig = {
    beds: { label: "Beds", color: "#059669" },
  };

  const totalAlerts = m
    ? (m.pendingClaimsCount || 0) +
      (m.privateEscalationsCount || 0) +
      (m.flaggedMetersCount || 0) +
      (m.urgentTicketsCount || 0)
    : 0;

  return (
    <>
      <div className="min-w-0 space-y-6">
        <PageHeader
          title="Owner Financial Overview"
          badge={
            data?.currentMonth ? (
              <Badge variant="secondary" className="tabular-nums">
                {data.currentMonth}
              </Badge>
            ) : null
          }
          description="Real-time rent collections, outstanding dues, occupancy distribution, and operational alerts."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {buildings.length > 1 && (
                <div className="w-full sm:w-48">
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
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover sm:min-h-[40px]"
              >
                <FileBarChart2 className="h-4 w-4" aria-hidden="true" />
                Reports &amp; Excel
              </Link>
            </div>
          }
        />

        {loading ? (
          <LoadingState message="Loading financial overview…" />
        ) : error ? (
          <ErrorState message={error} onRetry={loadDashboard} />
        ) : m ? (
          <>
            {/* KPI Stat Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat tone="positive" className="min-w-0">
                <StatLabel>Total Collected</StatLabel>
                <StatIcon>
                  <IndianRupee aria-hidden="true" />
                </StatIcon>
                <StatValue className="tabular-nums text-success">
                  {formatINR(m.totalRentCollected)}
                </StatValue>
                <StatComparison className="tabular-nums">
                  Owner {formatINR(m.ownerQrCollected)} · Warden {formatINR(m.wardenQrCollected)}
                </StatComparison>
              </Stat>

              <Stat tone={m.totalOutstandingRent > 0 ? "negative" : "positive"}>
                <StatLabel>Outstanding Rent</StatLabel>
                <StatIcon>
                  <TrendingDown aria-hidden="true" />
                </StatIcon>
                <StatValue className="tabular-nums text-danger">
                  {formatINR(m.totalOutstandingRent)}
                </StatValue>
                <StatComparison className="tabular-nums">
                  {m.overdueCount} overdue rent cycles
                </StatComparison>
              </Stat>

              <Stat>
                <StatLabel>Bed Occupancy</StatLabel>
                <StatIcon>
                  <BedDouble aria-hidden="true" />
                </StatIcon>
                <StatValue className="tabular-nums">
                  {m.occupiedBeds}/{m.totalBeds}
                </StatValue>
                <div className="mt-2 w-full">
                  <AppMeter
                    label="Utilization"
                    value={m.occupiedBeds}
                    max={Math.max(1, m.totalBeds)}
                    valueText={`Vacant ${m.vacantBeds} · Reserved ${m.reservedBeds}`}
                  />
                </div>
              </Stat>

              <Stat>
                <StatLabel>Warden Cash Position</StatLabel>
                <StatIcon>
                  <Wallet aria-hidden="true" />
                </StatIcon>
                <StatValue className="tabular-nums">
                  {formatINR(m.wardenCashPosition)}
                </StatValue>
                <StatComparison className="tabular-nums">
                  Approved Expenses: {formatINR(m.totalExpenses)}
                </StatComparison>
              </Stat>
            </div>

            {/* Real-Data Analytics Charts */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <Card className="p-0 lg:col-span-7">
                <CardHeader className="pb-2">
                  <CardTitle>Monthly Financial Breakdown</CardTitle>
                  <CardDescription>
                    Verified collections vs. outstanding dues &amp; approved expenses ({data?.currentMonth})
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Chart
                    type="bar"
                    data={cashflowChartData}
                    config={cashflowConfig}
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
                  <CardDescription>
                    Live distribution across {m.totalBeds} total beds
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Chart
                    type="donut"
                    data={occupancyChartData}
                    config={occupancyConfig}
                    categoryKey="status"
                    className="h-56"
                    aria-label="Bed occupancy distribution chart"
                  />
                </CardContent>
              </Card>
            </div>

            {/* Priority Action Queue */}
            <Card className="border-warning/25 bg-warning-soft/35">
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-sm font-bold text-foreground">
                  <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
                  Priority Action Queue
                </h2>
                <Badge variant={totalAlerts > 0 ? "destructive" : "success"}>
                  {totalAlerts} pending
                </Badge>
              </div>
              <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Link
                  href="/owner/billing"
                  className="group rounded-xl border border-border bg-surface p-3.5 transition hover:border-primary/40 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-muted-foreground">
                      Pending Payment Claims
                    </p>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <p className="tabular-nums mt-1.5 font-display text-xl font-bold text-foreground">
                    {m.pendingClaimsCount}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      (Owner: {m.pendingClaimsOwnerCount})
                    </span>
                  </p>
                </Link>

                <Link
                  href="/owner/helpdesk"
                  className="group rounded-xl border border-border bg-surface p-3.5 transition hover:border-primary/40 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                      <Lock className="h-3 w-3 text-primary" aria-hidden="true" /> Private Escalations
                    </p>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <p className="tabular-nums mt-1.5 font-display text-xl font-bold text-primary">
                    {m.privateEscalationsCount}
                  </p>
                </Link>

                <Link
                  href="/owner/electricity"
                  className="group rounded-xl border border-border bg-surface p-3.5 transition hover:border-primary/40 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-muted-foreground">
                      Flagged Meter Readings
                    </p>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <p className="tabular-nums mt-1.5 font-display text-xl font-bold text-warning">
                    {m.flaggedMetersCount}
                  </p>
                </Link>

                <Link
                  href="/owner/helpdesk"
                  className="group rounded-xl border border-border bg-surface p-3.5 transition hover:border-primary/40 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-muted-foreground">
                      Urgent Complaints
                    </p>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <p className="tabular-nums mt-1.5 font-display text-xl font-bold text-danger">
                    {m.urgentTicketsCount}
                  </p>
                </Link>
              </div>
            </Card>

            {/* Quick Operations Grid (desktop/tablet; mobile uses bottom bar + More hub) */}
            <div className="hidden min-w-0 grid-cols-3 gap-3 sm:grid lg:grid-cols-6">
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
    </>
  );
}
