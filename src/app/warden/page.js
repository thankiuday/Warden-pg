"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCheck,
  ChevronRight,
  LifeBuoy,
  Phone,
  Plus,
  Zap,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { AppMeter, ErrorState, StatusPill } from "@/components/ui/Primitives.jsx";
import {
  CompactEmptyRow,
  GroupedList,
  GroupedListRow,
  HomeSkeleton,
  PullToRefresh,
} from "@/components/ui/mobile";
import { formatINR } from "@/lib/clientFormat.js";

export default function WardenHomePage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setError("");
    try {
      const res = await apiFetch("/api/dashboard");
      setData(res);
    } catch (err) {
      setError(err.message);
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const pendingClaims = data?.pendingWardenClaims || [];
  const openTickets = data?.openTickets || [];
  const floorSummary = data?.floorSummary || [];

  return (
    <PullToRefresh onRefresh={loadDashboard}>
      <div className="space-y-4">
        <PageHeader
          title="Warden Operations"
          description="Daily verifications, assigned complaints, cash balance, and floor occupancy."
          hideActionsOnMobile
          actions={
            <div className="flex gap-2">
              <Link
                href="/warden/expenses"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary-hover"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Record Expense
              </Link>
              <Link
                href="/warden/electricity"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-foreground hover:bg-muted"
              >
                <Zap className="h-4 w-4 text-warning" aria-hidden="true" />
                Meter Reading
              </Link>
            </div>
          }
        />

        {loading ? (
          <HomeSkeleton />
        ) : error ? (
          <ErrorState message={error} onRetry={loadDashboard} />
        ) : (
          <>
            {/* Compact Partner Shift Hero Card */}
            <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 p-4 text-white shadow-elevated sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                    Cash in Hand (Verified)
                  </p>
                  <p className="tabular-nums mt-0.5 font-display text-2xl font-bold sm:text-3xl">
                    {formatINR(data?.wardenCash?.cashPosition || 0)}
                  </p>
                </div>
                <Link
                  href="/warden/expenses"
                  className="tap-press inline-flex min-h-[36px] items-center gap-1 rounded-full bg-white/15 px-3 text-[11px] font-bold text-white hover:bg-white/25"
                >
                  Ledger <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {/* Two tappable urgency KPI tiles */}
              <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                <Link
                  href="/warden/verify"
                  className="tap-press flex items-center justify-between rounded-2xl bg-white/10 px-3.5 py-2.5 backdrop-blur-sm hover:bg-white/15"
                >
                  <div>
                    <span className="block text-[10px] font-medium text-indigo-200">
                      Pending QR
                    </span>
                    <p className="tabular-nums font-display text-xl font-bold text-white">
                      {pendingClaims.length}
                    </p>
                  </div>
                  <CheckCheck
                    className={`h-5 w-5 ${pendingClaims.length > 0 ? "text-amber-300" : "text-emerald-300"}`}
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/warden/complaints"
                  className="tap-press flex items-center justify-between rounded-2xl bg-white/10 px-3.5 py-2.5 backdrop-blur-sm hover:bg-white/15"
                >
                  <div>
                    <span className="block text-[10px] font-medium text-indigo-200">
                      Open Tickets
                    </span>
                    <p className="tabular-nums font-display text-xl font-bold text-white">
                      {openTickets.length}
                    </p>
                  </div>
                  <LifeBuoy
                    className={`h-5 w-5 ${openTickets.length > 0 ? "text-rose-300" : "text-emerald-300"}`}
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>

            {/* 4-Across Quick Ops Dock */}
            <section aria-label="Quick Operations" className="grid grid-cols-4 gap-2 pt-0.5">
              {[
                { href: "/warden/verify", label: "Verify", icon: CheckCheck, tint: "bg-success-soft text-success" },
                { href: "/warden/expenses", label: "Expense", icon: Plus, tint: "bg-primary-soft text-primary" },
                { href: "/warden/electricity", label: "Meters", icon: Zap, tint: "bg-warning-soft text-warning" },
                { href: "/warden/staff", label: "Staff", icon: Phone, tint: "bg-info-soft text-info" },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    className="tap-press flex flex-col items-center gap-1.5 rounded-2xl py-2 text-center"
                  >
                    <div className={`flex h-12 w-12 items-center justify-center rounded-2xl shadow-xs ${item.tint}`}>
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-semibold text-foreground">{item.label}</span>
                  </Link>
                );
              })}
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              {/* Pending QR Claims Queue */}
              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Pending QR Claims
                  </h2>
                  <Link
                    href="/warden/verify"
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-primary"
                  >
                    Review <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                {pendingClaims.length ? (
                  <GroupedList>
                    {pendingClaims.slice(0, 5).map((c) => (
                      <GroupedListRow
                        key={c._id}
                        href="/warden/verify"
                        icon={CheckCheck}
                        iconTint="bg-warning-soft text-warning"
                        title={`${c.tenantName} · Rm ${c.roomNumber}`}
                        subtitle={c.utrNumber ? `UTR ${c.utrNumber}` : "Screenshot proof"}
                        trailing={
                          <span className="tabular-nums font-display text-sm font-bold text-foreground">
                            {formatINR(c.amountPaid)}
                          </span>
                        }
                      />
                    ))}
                  </GroupedList>
                ) : (
                  <CompactEmptyRow
                    title="All QR claims verified"
                    subtitle="Zero pending checks"
                    tone="success"
                  />
                )}
              </section>

              {/* Open Operational Tickets */}
              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Active Complaints
                  </h2>
                  <Link
                    href="/warden/complaints"
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-primary"
                  >
                    Board <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                {openTickets.length ? (
                  <GroupedList>
                    {openTickets.slice(0, 5).map((t) => (
                      <GroupedListRow
                        key={t._id}
                        href="/warden/complaints"
                        icon={LifeBuoy}
                        iconTint={t.urgency === "URGENT" ? "bg-danger-soft text-danger" : "bg-primary-soft text-primary"}
                        title={t.subject}
                        subtitle={`${t.ticketCode} · Room ${t.roomNumber || "-"}`}
                        trailing={<StatusPill status={t.urgency} className="h-5 px-2 text-[10px]" />}
                      />
                    ))}
                  </GroupedList>
                ) : (
                  <CompactEmptyRow
                    title="No open complaints"
                    subtitle="All tickets handled"
                    tone="success"
                  />
                )}
              </section>
            </div>

            {/* Horizontal Floor Occupancy Rail */}
            {floorSummary.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Floor Occupancy
                  </h2>
                  <Link
                    href="/warden/rooms"
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-primary"
                  >
                    Bed Map <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                <div className="no-scrollbar -mx-3 flex snap-x gap-2.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
                  {floorSummary.map((f) => (
                    <Link
                      key={f.floor}
                      href="/warden/rooms"
                      className="tap-press min-w-[180px] shrink-0 snap-start rounded-2xl border border-border/80 bg-surface p-3.5 shadow-card"
                    >
                      <AppMeter
                        label={f.floor === 0 ? "Ground Floor" : `Floor ${f.floor}`}
                        value={f.occupied}
                        max={Math.max(1, f.total)}
                        valueText={`${f.occupied}/${f.total}`}
                      />
                      <p className="tabular-nums mt-2 text-[11px] text-muted-foreground">
                        Vacant: <strong className="text-success">{f.vacant}</strong> · Reserved: {f.reserved}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </PullToRefresh>
  );
}
