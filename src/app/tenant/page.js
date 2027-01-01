"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/keyframery/alert";
import {
  ArrowRight,
  CreditCard,
  FileText,
  Home as HomeIcon,
  LifeBuoy,
  Megaphone,
  Phone,
  Upload,
} from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { Card, EmptyState, ErrorState, LoadingState, StatusPill } from "@/components/ui/Primitives.jsx";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

export default function TenantHomePage() {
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

  const activeSub = data?.activeSubscription;
  const outstanding = data?.outstandingBalance || 0;
  const pinnedNotice = data?.pinnedNotices?.[0] || null;

  return (
    <>
      <div className="space-y-5">
        {loading ? (
          <LoadingState message="Loading your stay & rent summary…" />
        ) : error ? (
          <ErrorState message={error} onRetry={loadDashboard} />
        ) : (
          <>
            {/* Consumer-Grade Rent Wallet Hero Card */}
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 p-5 text-white shadow-elevated sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-200/90">
                    {outstanding > 0 ? "Rent & Electricity Due" : "Account Status"}
                  </p>
                  <p className="tabular-nums mt-1.5 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                    {formatINR(outstanding)}
                  </p>
                </div>
                <StatusPill status={activeSub?.status || "PAID"} />
              </div>

              {activeSub ? (
                <div className="mt-4 grid gap-1.5 rounded-2xl bg-white/10 p-3.5 text-xs text-indigo-100 backdrop-blur-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-indigo-200">Billing Cycle</span>
                    <span className="tabular-nums font-semibold text-white">
                      {formatDateDDMMMYYYY(activeSub.cycleStart)} –{" "}
                      {formatDateDDMMMYYYY(activeSub.cycleEnd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-indigo-200">Due Date</span>
                    <span className="tabular-nums font-semibold text-white">
                      {formatDateDDMMMYYYY(activeSub.dueDate)}
                    </span>
                  </div>
                  {activeSub.proRataBreakdown && (
                    <p className="mt-1 border-t border-white/15 pt-1.5 text-[11px] text-indigo-200">
                      {activeSub.proRataBreakdown}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-indigo-200">
                  No active rent dues right now. You are all caught up!
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2.5">
                <Link
                  href="/tenant/payments"
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-5 py-2.5 text-sm font-bold text-slate-900 shadow-sm transition hover:bg-primary-soft"
                >
                  <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
                  {outstanding > 0 ? "Pay Rent Now" : "View Payments"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/tenant/statement"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-white/15 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/25"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Statement
                </Link>
              </div>
            </div>

            {/* Pinned PG Notice */}
            {pinnedNotice && (
              <Alert
                variant={pinnedNotice.priority === "URGENT" ? "destructive" : "default"}
                className="rounded-2xl"
              >
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2">
                  <AlertTitle>{pinnedNotice.title}</AlertTitle>
                  <StatusPill status={pinnedNotice.priority} />
                </div>
                <AlertDescription>{pinnedNotice.message}</AlertDescription>
              </Alert>
            )}

            {/* Quick-Action Grid */}
            <section aria-label="Quick Actions">
              <h2 className="mb-3 font-display text-sm font-bold text-foreground">
                Quick Actions
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                {[
                  {
                    href: "/tenant/payments",
                    label: "Pay Rent",
                    icon: CreditCard,
                    tint: "bg-primary-soft text-primary",
                  },
                  {
                    href: "/tenant/payments?upload=1",
                    label: "Upload Receipt",
                    icon: Upload,
                    tint: "bg-success-soft text-success",
                  },
                  {
                    href: "/tenant/helpdesk",
                    label: "Raise Ticket",
                    icon: LifeBuoy,
                    tint: "bg-warning-soft text-warning",
                  },
                  {
                    href: "/tenant/contacts",
                    label: "Staff Contacts",
                    icon: Phone,
                    tint: "bg-info-soft text-info",
                  },
                  {
                    href: "/tenant/contacts#house",
                    label: "House Info",
                    icon: HomeIcon,
                    tint: "bg-violet-50 text-violet-600",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      className="group flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-surface p-3.5 text-center shadow-card transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-elevated"
                    >
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-xl transition group-hover:scale-105 ${item.tint}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <span className="text-xs font-semibold text-foreground">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </section>

            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              {/* Active Complaint Tracker */}
              <section className="min-w-0 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="min-w-0 truncate font-display text-sm font-bold text-foreground">
                    Active Complaints
                  </h2>
                  <Link
                    href="/tenant/helpdesk"
                    className="shrink-0 text-xs font-semibold text-primary hover:underline"
                  >
                    View all
                  </Link>
                </div>
                {data?.activeTickets?.length ? (
                  <div className="space-y-2.5">
                    {data.activeTickets.map((t) => (
                      <Card key={t._id} className="min-w-0 p-4">
                        <div className="flex min-w-0 items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="tabular-nums truncate text-[11px] font-semibold text-muted-foreground">
                              {t.ticketCode} · {t.category.replace(/_/g, " ")}
                            </p>
                            <p className="truncate text-sm font-semibold text-foreground">
                              {t.subject}
                            </p>
                          </div>
                          <StatusPill status={t.status} className="shrink-0" />
                        </div>
                      </Card>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={LifeBuoy}
                    title="No active complaints"
                    description="Everything looks smooth! Raise a ticket anytime if you need assistance."
                  />
                )}
              </section>

              {/* Recent Payment Activity */}
              <section className="min-w-0 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="min-w-0 truncate font-display text-sm font-bold text-foreground">
                    Recent Payment Claims
                  </h2>
                  <Link
                    href="/tenant/payments"
                    className="shrink-0 text-xs font-semibold text-primary hover:underline"
                  >
                    History
                  </Link>
                </div>
                {data?.recentClaims?.length ? (
                  <div className="space-y-2.5">
                    {data.recentClaims.map((c) => (
                      <Card key={c._id} className="min-w-0 p-4">
                        <div className="flex min-w-0 items-center justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="tabular-nums text-sm font-bold text-foreground">
                              {formatINR(c.amountPaid)}
                            </p>
                            <p className="tabular-nums truncate text-xs text-muted-foreground">
                              UTR {c.utrNumber} · {c.paidTo} QR · {formatDateDDMMMYYYY(c.createdAt)}
                            </p>
                          </div>
                          <StatusPill status={c.status} className="shrink-0" />
                        </div>
                      </Card>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={CreditCard}
                    title="No payment proofs yet"
                    description="Your submitted UPI payment claims and verified receipts will appear here."
                  />
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </>
  );
}
