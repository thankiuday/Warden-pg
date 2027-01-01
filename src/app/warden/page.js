"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Stat,
  StatComparison,
  StatIcon,
  StatLabel,
  StatValue,
} from "@/components/keyframery/stat";
import { ArrowRight, CheckCheck, LifeBuoy, Plus, Wallet, Zap } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { AppMeter, Card, EmptyState, ErrorState, LoadingState, StatusPill } from "@/components/ui/Primitives.jsx";
import { formatINR } from "@/lib/clientFormat.js";

export default function WardenHomePage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(() => {
    setLoading(true);
    setError("");
    apiFetch("/api/dashboard")
      .then(setData)
      .catch((err) => {
        setError(err.message);
        showToast(err.message, "error");
      })
      .finally(() => setLoading(false));
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const pendingClaims = data?.pendingWardenClaims || [];
  const openTickets = data?.openTickets || [];
  const floorSummary = data?.floorSummary || [];

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Warden Operations"
          description="Daily verifications, assigned complaints, cash balance, and floor occupancy."
          actions={
            <div className="flex flex-wrap gap-2">
              <Link
                href="/warden/expenses"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Record Expense
              </Link>
              <Link
                href="/warden/electricity"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
              >
                <Zap className="h-4 w-4 text-warning" aria-hidden="true" />
                Meter Reading
              </Link>
            </div>
          }
        />

        {loading ? (
          <LoadingState message="Loading warden operations…" />
        ) : error ? (
          <ErrorState message={error} onRetry={loadDashboard} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat className="min-w-0">
                <StatLabel>Warden Cash Position</StatLabel>
                <StatIcon><Wallet aria-hidden="true" /></StatIcon>
                <StatValue className="tabular-nums">
                  {formatINR(data?.wardenCash?.cashPosition || 0)}
                </StatValue>
                <StatComparison>Net cash held by warden</StatComparison>
              </Stat>

              <Stat tone={pendingClaims.length > 0 ? "negative" : "positive"}>
                <StatLabel>Warden QR Claims Pending</StatLabel>
                <StatIcon><CheckCheck aria-hidden="true" /></StatIcon>
                <StatValue className="tabular-nums">{pendingClaims.length}</StatValue>
                <StatComparison>Awaiting UTR verification</StatComparison>
              </Stat>

              <Stat tone={openTickets.length > 0 ? "negative" : "positive"}>
                <StatLabel>Open Complaints</StatLabel>
                <StatIcon><LifeBuoy aria-hidden="true" /></StatIcon>
                <StatValue className="tabular-nums">{openTickets.length}</StatValue>
                <StatComparison>Active operational tickets</StatComparison>
              </Stat>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {/* Claims Awaiting Verification */}
              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-foreground">
                    Warden QR Claims Awaiting Verification
                  </h2>
                  <Link
                    href="/warden/verify"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    Review all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                {pendingClaims.length ? (
                  <div className="divide-y divide-border">
                    {pendingClaims.slice(0, 5).map((c) => (
                      <div key={c._id} className="flex items-center justify-between gap-3 py-3 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {c.tenantName} · Room {c.roomNumber}
                          </p>
                          <p className="tabular-nums mt-0.5 text-muted-foreground">
                            UTR {c.utrNumber}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="tabular-nums font-bold text-foreground">
                            {formatINR(c.amountPaid)}
                          </p>
                          <div className="mt-1">
                            <StatusPill status={c.status} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={CheckCheck}
                    title="All caught up"
                    description="All Warden QR payment claims have been verified."
                  />
                )}
              </Card>

              {/* Open & Urgent Complaints */}
              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-foreground">
                    Active Operational Complaints
                  </h2>
                  <Link
                    href="/warden/complaints"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    Open board <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                {openTickets.length ? (
                  <div className="divide-y divide-border">
                    {openTickets.slice(0, 5).map((t) => (
                      <div key={t._id} className="flex items-center justify-between gap-3 py-3 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{t.subject}</p>
                          <p className="tabular-nums mt-0.5 text-muted-foreground">
                            {t.ticketCode} · Room {t.roomNumber || "-"}
                          </p>
                        </div>
                        <StatusPill status={t.urgency} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={LifeBuoy}
                    title="No open complaints"
                    description="No active operational tickets assigned right now."
                  />
                )}
              </Card>
            </div>

            {/* Floor-wise Occupancy Snapshot */}
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-foreground">
                  Floor-Wise Occupancy Snapshot
                </h2>
                <Link
                  href="/warden/rooms"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  Manage beds <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {floorSummary.map((f) => (
                  <div key={f.floor} className="rounded-xl border border-border bg-background/60 p-3.5 text-xs">
                    <AppMeter
                      label={f.floor === 0 ? "Ground Floor" : `Floor ${f.floor}`}
                      value={f.occupied}
                      max={Math.max(1, f.total)}
                      valueText={`${f.occupied}/${f.total}`}
                    />
                    <p className="tabular-nums mt-2 text-[11px] text-muted-foreground">
                      Vacant: {f.vacant} · Reserved: {f.reserved}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
