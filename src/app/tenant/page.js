"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/keyframery/alert";
import {
  ChevronRight,
  CreditCard,
  Download,
  FileText,
  LifeBuoy,
  Megaphone,
  QrCode,
  ShieldCheck,
  Upload,
  Wifi,
} from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { ErrorState, StatusPill } from "@/components/ui/Primitives.jsx";
import {
  CompactEmptyRow,
  GroupedList,
  GroupedListRow,
  HomeSkeleton,
  PassbookRow,
  PullToRefresh,
} from "@/components/ui/mobile";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

function getDueCountdown(dueDate) {
  if (!dueDate) return null;
  const diffDays = Math.ceil((new Date(dueDate).getTime() - Date.now()) / 86400000);
  if (diffDays < 0) return `Overdue by ${Math.abs(diffDays)}d`;
  if (diffDays === 0) return "Due today";
  if (diffDays <= 7) return `Due in ${diffDays}d`;
  return null;
}

export default function TenantHomePage() {
  const { showToast, canInstall, promptInstall } = useToast();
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

  const activeSub = data?.activeSubscription;
  const outstanding = data?.outstandingBalance || 0;
  const unpaidAcCount = data?.unpaidAcBillsCount || 0;
  const unpaidAcTotal = data?.unpaidAcBillsTotalPaise || 0;
  const pinnedNotice = data?.pinnedNotices?.[0] || null;
  const deposit = data?.depositSummary || null;
  const showDepositCard =
    deposit && (deposit.agreedPaise > 0 || deposit.collectedPaise > 0 || deposit.refundedPaise > 0);
  const countdown = outstanding > 0 ? getDueCountdown(activeSub?.dueDate) : null;

  return (
    <PullToRefresh onRefresh={loadDashboard}>
      <div className="space-y-4">
        {loading ? (
          <HomeSkeleton />
        ) : error ? (
          <ErrorState message={error} onRetry={loadDashboard} />
        ) : (
          <>
            {/* CRED-style Rent Pass Hero */}
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 p-4.5 text-white shadow-elevated sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-200/90">
                    {outstanding > 0 ? "Rent & Electricity Due" : "All Caught Up"}
                  </p>
                  <p className="tabular-nums mt-1 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                    {formatINR(outstanding)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusPill status={activeSub?.status || "PAID"} />
                  {countdown && (
                    <span className="tabular-nums rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                      {countdown}
                    </span>
                  )}
                </div>
              </div>

              {activeSub ? (
                <div className="mt-3.5 flex items-center justify-between gap-2 rounded-2xl bg-white/10 px-3.5 py-2.5 text-xs backdrop-blur-sm">
                  <span className="text-indigo-200">
                    {formatDateDDMMMYYYY(activeSub.cycleStart)} – {formatDateDDMMMYYYY(activeSub.cycleEnd)}
                  </span>
                  <span className="tabular-nums shrink-0 font-semibold text-white">
                    Due {formatDateDDMMMYYYY(activeSub.dueDate)}
                  </span>
                </div>
              ) : (
                <p className="mt-2.5 text-xs text-indigo-200">
                  No pending dues right now. Enjoy your stay!
                </p>
              )}

              <div className="mt-4 flex items-center gap-2">
                <Link
                  href="/tenant/payments"
                  className="tap-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-4 text-sm font-bold text-slate-900 shadow-sm hover:bg-primary-soft"
                >
                  <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
                  {outstanding > 0 ? `Pay ${formatINR(outstanding)}` : "Payments"}
                </Link>
                <Link
                  href="/tenant/statement"
                  aria-label="Open Financial Statement"
                  className="tap-press inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-4 text-xs font-bold text-white hover:bg-white/25"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  <span>Ledger</span>
                </Link>
              </div>
            </div>

            {unpaidAcCount > 0 ? (
              <Link
                href="/tenant/payments?tab=ac-bills"
                className="tap-press flex items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs shadow-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-foreground">
                    {unpaidAcCount} Unpaid AC Electricity Bill{unpaidAcCount === 1 ? "" : "s"}
                  </p>
                  <p className="text-muted-foreground">
                    Separate from monthly rent · Pay yours or all roommates
                  </p>
                </div>
                <span className="tabular-nums shrink-0 rounded-full bg-surface px-3 py-1 text-xs font-bold text-warning ring-1 ring-warning/30">
                  {formatINR(unpaidAcTotal)}
                </span>
              </Link>
            ) : null}

            {/* PhonePe-style 4-Across Borderless Quick Action Dock */}
            <section aria-label="Quick Actions" className="grid grid-cols-4 gap-2 pt-0.5">
              {[
                { href: "/tenant/payments", label: "Pay QR", icon: QrCode, tint: "bg-primary-soft text-primary" },
                { href: "/tenant/payments?upload=1", label: "Upload", icon: Upload, tint: "bg-success-soft text-success" },
                { href: "/tenant/helpdesk", label: "Help", icon: LifeBuoy, tint: "bg-warning-soft text-warning" },
                { href: "/tenant/contacts#house", label: "Wi-Fi", icon: Wifi, tint: "bg-info-soft text-info" },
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
                    <span className="text-[11px] font-semibold text-foreground">
                      {item.label}
                    </span>
                  </Link>
                );
              })}
            </section>

            {/* Pinned Urgent Notice */}
            {pinnedNotice && (
              <Alert
                variant={pinnedNotice.priority === "URGENT" ? "destructive" : "default"}
                className="rounded-2xl"
              >
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2">
                  <AlertTitle>{pinnedNotice.title}</AlertTitle>
                  <StatusPill status={pinnedNotice.priority} className="h-5 px-2 text-[10px]" />
                </div>
                <AlertDescription>{pinnedNotice.message}</AlertDescription>
              </Alert>
            )}

            {/* Compact Security Deposit Row */}
            {showDepositCard && (
              <GroupedList>
                <GroupedListRow
                  href="/tenant/statement#deposit"
                  icon={ShieldCheck}
                  iconTint="bg-success-soft text-success"
                  title={
                    deposit.status === "PENDING_COLLECTION"
                      ? "Deposit Pending"
                      : deposit.status === "REFUND_PENDING"
                        ? "Refund Pending"
                        : deposit.status === "REFUNDED"
                          ? "Deposit Refunded"
                          : "Security Deposit Held"
                  }
                  subtitle={
                    deposit.status === "HELD"
                      ? "Separate refundable fund"
                      : deposit.status === "PENDING_COLLECTION"
                        ? "Awaiting receipt confirmation"
                        : deposit.status === "REFUND_PENDING"
                          ? "Payout pending from Owner"
                          : "Settled — tap for details"
                  }
                  trailing={
                    <span className="tabular-nums font-display text-sm font-bold text-foreground">
                      {formatINR(
                        deposit.status === "PENDING_COLLECTION"
                          ? deposit.agreedPaise
                          : deposit.status === "REFUNDED"
                            ? deposit.refundedPaise
                            : deposit.netHeldPaise || deposit.agreedPaise
                      )}
                    </span>
                  }
                />
              </GroupedList>
            )}

            {/* Subtle Install App Nudge (only on mobile when installable) */}
            {canInstall && (
              <button
                type="button"
                onClick={promptInstall}
                className="tap-press flex w-full items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface px-3.5 py-3 text-left shadow-card"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <Download className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-display text-xs font-bold text-foreground">
                      Install Warden PG App
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      One-tap home screen access
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-primary-soft px-3 py-1 text-[11px] font-bold text-primary">
                  Install
                </span>
              </button>
            )}

            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              {/* Active Complaints */}
              <section className="min-w-0 space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Active Complaints
                  </h2>
                  <Link
                    href="/tenant/helpdesk"
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-primary"
                  >
                    All <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                {data?.activeTickets?.length ? (
                  <GroupedList>
                    {data.activeTickets.map((t) => (
                      <GroupedListRow
                        key={t._id}
                        href="/tenant/helpdesk"
                        icon={LifeBuoy}
                        iconTint="bg-warning-soft text-warning"
                        title={t.subject}
                        subtitle={`${t.ticketCode} · ${t.category.replace(/_/g, " ")}`}
                        trailing={<StatusPill status={t.status} className="h-5 px-2 text-[10px]" />}
                      />
                    ))}
                  </GroupedList>
                ) : (
                  <CompactEmptyRow
                    title="No open complaints"
                    subtitle="Everything looks smooth"
                    tone="success"
                  />
                )}
              </section>

              {/* Recent Payment Claims */}
              <section className="min-w-0 space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Recent Payments
                  </h2>
                  <Link
                    href="/tenant/payments"
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-primary"
                  >
                    History <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                {data?.recentClaims?.length ? (
                  <GroupedList>
                    {data.recentClaims.map((c) => (
                      <PassbookRow
                        key={c._id}
                        direction="in"
                        title={`${c.paidTo} QR · ${formatDateDDMMMYYYY(c.createdAt)}`}
                        subtitle={c.utrNumber ? `UTR ${c.utrNumber}` : "Screenshot proof"}
                        amountText={formatINR(c.amountPaid)}
                        status={c.status}
                      />
                    ))}
                  </GroupedList>
                ) : (
                  <CompactEmptyRow
                    icon={CreditCard}
                    title="No payment proofs yet"
                    subtitle="Submitted UPI proofs appear here"
                  />
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </PullToRefresh>
  );
}
