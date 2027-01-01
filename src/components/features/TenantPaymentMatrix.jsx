"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Download,
  MessageCircle,
  Search,
  Wallet,
  Zap,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/keyframery/table";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { SelectField } from "@/components/ui/FormControls.jsx";
import {
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InputField,
  NumberField,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  HorizontalChipRail,
  MonthStepper,
  PullToRefresh,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { formatDateDDMMMYYYY, formatINR, getCurrentMonthIst } from "@/lib/clientFormat.js";

function humanStatusLabel(status) {
  switch (status) {
    case "PAID":
      return "Paid";
    case "PARTIAL":
      return "Partial";
    case "PARTIALLY_PAID":
      return "Partial";
    case "PENDING_PROOF":
      return "Proof Pending";
    case "PENDING_VERIFICATION":
      return "Proof Pending";
    case "OVERDUE":
      return "Overdue";
    case "DUE":
      return "Due";
    case "UNPAID":
      return "Unpaid";
    case "NO_CYCLE":
    case "NO_BILL":
      return "—";
    default:
      return String(status || "").replace(/_/g, " ");
  }
}

export function TenantPaymentMatrix({ role = "OWNER", initialQuery = "" }) {
  const { showToast } = useToast();
  const isOwner = role === "OWNER";

  const [range, setRange] = useState("month");
  const [billingMonth, setBillingMonth] = useState(getCurrentMonthIst());
  const [buildingFilter, setBuildingFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState(initialQuery);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Tenant detail drawer
  const [selectedRow, setSelectedRow] = useState(null);
  const [statement, setStatement] = useState(null);
  const [stmtLoading, setStmtLoading] = useState(false);

  // Direct Cash Rent form inside drawer
  const [cashRentSub, setCashRentSub] = useState(null);
  const [cashAmount, setCashAmount] = useState("");
  const [cashMode, setCashMode] = useState("CASH");
  const [cashNote, setCashNote] = useState("");
  const [busyKey, setBusyKey] = useState("");

  const loadMatrix = useCallback(
    async (signal) => {
      setLoading(true);
      setLoadError("");
      try {
        const params = new URLSearchParams({
          range,
          billingMonth,
          filter: statusFilter,
        });
        if (buildingFilter !== "ALL") params.set("buildingId", buildingFilter);
        if (search.trim()) params.set("q", search.trim());
        const res = await apiFetch(`/api/tenants/payment-summary?${params.toString()}`, { signal });
        setData(res);
      } catch (err) {
        if (err?.errorCode === "ABORTED") return;
        setLoadError(err.message || "Could not load tenant payment summary.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [range, billingMonth, buildingFilter, statusFilter, search]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => loadMatrix(controller.signal), search ? 180 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadMatrix, search]);

  const openTenantDrawer = async (row) => {
    setSelectedRow(row);
    setCashRentSub(null);
    setStmtLoading(true);
    setStatement(null);
    try {
      const res = await apiFetch(`/api/tenants/${row.tenantId}/statement`);
      setStatement(res);
    } catch (err) {
      showToast(err.message || "Could not load statement", "error");
    } finally {
      setStmtLoading(false);
    }
  };

  const refreshAfterPayment = async (tenantId) => {
    await loadMatrix();
    if (tenantId) {
      try {
        const res = await apiFetch(`/api/tenants/${tenantId}/statement`);
        setStatement(res);
      } catch {
        // non-blocking
      }
    }
  };

  const handleDirectRentSubmit = async (e) => {
    e.preventDefault();
    if (!cashRentSub || !selectedRow) return;
    const amt = Number(cashAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast("Enter a valid payment amount.", "error");
      return;
    }
    setBusyKey(`rent-${cashRentSub._id}`);
    try {
      await apiFetch("/api/claims/direct", {
        method: "POST",
        body: {
          subscriptionId: cashRentSub._id,
          amountRupees: amt,
          paymentMode: cashMode,
          note: cashNote.trim(),
        },
      });
      showToast(`Recorded ${formatINR(Math.round(amt * 100))} rent payment (${cashMode})`);
      setCashRentSub(null);
      setCashAmount("");
      setCashNote("");
      await refreshAfterPayment(selectedRow.tenantId);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusyKey("");
    }
  };

  const handleMarkAcSharePaid = async (bill, tenantId, tenantName) => {
    setBusyKey(`ac-${bill.readingId || bill._id}`);
    try {
      await apiFetch(`/api/ac-bills/${bill.readingId || bill._id}/direct-pay`, {
        method: "POST",
        body: {
          paymentScope: "SELF",
          tenantId,
          paymentMode: "CASH",
        },
      });
      showToast(`Marked ${tenantName}'s AC share as PAID (Cash)`);
      await refreshAfterPayment(tenantId);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusyKey("");
    }
  };

  const s = data?.summary;
  const rows = data?.tenants || [];

  return (
    <PullToRefresh onRefresh={() => loadMatrix()}>
      <div className="space-y-3.5">
        {/* Compact Filter Bar */}
        <div className="space-y-2 rounded-2xl border border-border bg-surface p-2.5 shadow-xs sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:space-y-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/70 p-1">
              {[
                { key: "month", label: "Month" },
                { key: "all", label: "All Time" },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setRange(opt.key)}
                  className={`tap-press min-h-[34px] rounded-lg px-3 text-[11px] font-bold transition ${
                    range === opt.key
                      ? "bg-surface text-foreground shadow-xs ring-1 ring-border/70"
                      : "text-muted-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {range === "month" ? (
              <MonthStepper value={billingMonth} onChange={setBillingMonth} />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1 sm:flex-initial">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, room, phone…"
                aria-label="Search tenants"
                className="min-h-[38px] w-full rounded-xl border border-border bg-background pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
            </div>
            {(data?.buildings?.length || 0) > 1 ? (
              <div className="min-w-[130px]">
                <SelectField
                  id="tp-bld"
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

        {/* Summary KPIs */}
        {s ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-border bg-surface p-3 shadow-xs">
              <p className="text-[11px] font-medium text-muted-foreground">Rent Collected</p>
              <p className="tabular-nums mt-0.5 text-base font-bold text-success">
                {formatINR(s.totalRentCollectedPaise)}
              </p>
              <p className="tabular-nums text-[10px] text-muted-foreground">
                Due: {formatINR(s.totalRentDuePaise)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-3 shadow-xs">
              <p className="text-[11px] font-medium text-muted-foreground">AC Collected</p>
              <p className="tabular-nums mt-0.5 text-base font-bold text-success">
                {formatINR(s.totalAcCollectedPaise)}
              </p>
              <p className="tabular-nums text-[10px] text-muted-foreground">
                Unpaid: {formatINR(s.totalAcUnpaidPaise)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-3 shadow-xs">
              <p className="text-[11px] font-medium text-muted-foreground">Fully Paid</p>
              <p className="tabular-nums mt-0.5 text-base font-bold text-foreground">
                {s.fullyPaidCount} / {s.totalTenants}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {s.pendingProofCount} awaiting review
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-3 shadow-xs">
              <p className="text-[11px] font-medium text-muted-foreground">Deposits Held</p>
              <p className="tabular-nums mt-0.5 text-base font-bold text-foreground">
                {formatINR(s.totalDepositsHeldPaise)}
              </p>
              <p className="text-[10px] text-muted-foreground">From ledger</p>
            </div>
          </div>
        ) : null}

        {/* Filter Chips */}
        <HorizontalChipRail
          ariaLabel="Filter tenants by payment status"
          value={statusFilter}
          onChange={(v) => setStatusFilter(v || "ALL")}
          options={[
            { value: "ALL", label: "All", count: s?.totalTenants },
            { value: "PAID", label: "Fully Paid", count: s?.fullyPaidCount },
            { value: "PENDING_PROOF", label: "Proof Pending", count: s?.pendingProofCount || undefined, urgent: Boolean(s?.pendingProofCount) },
            { value: "RENT_DUE", label: "Rent Due", count: s?.rentUnpaidCount || undefined },
            { value: "AC_DUE", label: "AC Due", count: s?.acUnpaidCount || undefined },
            { value: "OVERDUE", label: "Overdue", count: s?.overdueCount || undefined, urgent: Boolean(s?.overdueCount) },
          ]}
        />

        {loading ? (
          <SkeletonCard lines={5} />
        ) : loadError ? (
          <ErrorState title="Could not load tenant payments" message={loadError} onRetry={() => loadMatrix()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No tenants match this filter"
            description="Try switching to All Time, clearing search, or choosing another filter chip."
          />
        ) : (
          <Card className="p-0 overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tenant &amp; Room</TableHead>
                    <TableHead>Rent</TableHead>
                    <TableHead>AC Electricity</TableHead>
                    <TableHead>Deposit</TableHead>
                    <TableHead className="text-right">Total Due</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => {
                    const firstAc = r.ac.bills?.[0];
                    return (
                      <TableRow
                        key={r.tenantId}
                        className="cursor-pointer hover:bg-muted/40"
                        onClick={() => openTenantDrawer(r)}
                      >
                        <TableCell>
                          <p className="font-bold text-foreground">{r.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {r.buildingName ? `${r.buildingName} · ` : ""}Room {r.roomNumber}/{r.bedNumber}
                            {r.phone ? ` · ${r.phone}` : ""}
                          </p>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <StatusPill
                              status={r.rent.status === "NO_CYCLE" ? "INACTIVE" : r.rent.status}
                              label={humanStatusLabel(r.rent.status)}
                              className="h-5 px-2 text-[10px]"
                            />
                            <p className="tabular-nums text-[11px] text-muted-foreground">
                              {formatINR(r.rent.paidPaise)} / {formatINR(r.rent.billedPaise)}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          {r.ac.status === "NO_BILL" ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : (
                            <div className="space-y-1">
                              <StatusPill
                                status={r.ac.status}
                                label={humanStatusLabel(r.ac.status)}
                                className="h-5 px-2 text-[10px]"
                              />
                              <p className="tabular-nums text-[11px] text-muted-foreground">
                                {r.ac.unpaidPaise > 0
                                  ? `${formatINR(r.ac.unpaidPaise)} unpaid`
                                  : r.ac.pendingVerificationPaise > 0
                                    ? `${formatINR(r.ac.pendingVerificationPaise)} in review`
                                    : formatINR(r.ac.paidPaise)}
                                {firstAc && firstAc.roomTotalCount > 1
                                  ? ` · Room ${firstAc.roomPaidCount}/${firstAc.roomTotalCount} paid`
                                  : ""}
                              </p>
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          {r.deposit.heldPaise > 0 ? (
                            <div className="space-y-0.5">
                              <StatusPill status="HELD" className="h-5 px-2 text-[10px]" />
                              <p className="tabular-nums text-[11px] font-semibold">
                                {formatINR(r.deposit.heldPaise)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              {r.deposit.status === "PENDING_COLLECTION"
                                ? `Pending ${formatINR(r.deposit.agreedPaise)}`
                                : "N/A"}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {r.actionableDuePaise > 0 ? (
                            <span className="tabular-nums font-bold text-danger">
                              {formatINR(r.actionableDuePaise)}
                            </span>
                          ) : r.pendingProofTotalPaise > 0 ? (
                            <span className="tabular-nums text-xs font-bold text-info">
                              Review {formatINR(r.pendingProofTotalPaise)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-success">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Clear
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            {r.whatsappUrl ? (
                              <a
                                href={r.whatsappUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-success-soft text-success hover:bg-success/20"
                                title="Send WhatsApp reminder"
                                aria-label={`Send WhatsApp reminder to ${r.name}`}
                              >
                                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            ) : null}
                            <Button
                              variant="secondary"
                              onClick={() => openTenantDrawer(r)}
                              className="min-h-[32px] px-2.5 text-xs"
                            >
                              Details
                              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Card List */}
            <div className="divide-y divide-border md:hidden">
              {rows.map((r) => {
                const firstAc = r.ac.bills?.[0];
                return (
                  <button
                    key={r.tenantId}
                    type="button"
                    onClick={() => openTenantDrawer(r)}
                    className="tap-press flex w-full flex-col gap-2 px-3.5 py-3 text-left transition hover:bg-muted/30"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold text-foreground">
                          {r.name}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Room {r.roomNumber}/{r.bedNumber}
                          {r.buildingName ? ` · ${r.buildingName}` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        {r.actionableDuePaise > 0 ? (
                          <p className="tabular-nums text-sm font-bold text-danger">
                            {formatINR(r.actionableDuePaise)}
                          </p>
                        ) : r.pendingProofTotalPaise > 0 ? (
                          <p className="tabular-nums text-xs font-bold text-info">
                            Review {formatINR(r.pendingProofTotalPaise)}
                          </p>
                        ) : (
                          <p className="text-xs font-bold text-success">All Clear</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <StatusPill
                        status={r.rent.status === "NO_CYCLE" ? "INACTIVE" : r.rent.status}
                        label={`Rent: ${humanStatusLabel(r.rent.status)}${r.rent.duePaise > 0 ? ` ${formatINR(r.rent.duePaise)}` : ""}`}
                        className="h-5 px-2 text-[10px]"
                      />
                      {r.ac.status !== "NO_BILL" ? (
                        <StatusPill
                          status={r.ac.status}
                          label={`AC: ${humanStatusLabel(r.ac.status)}${r.ac.unpaidPaise > 0 ? ` ${formatINR(r.ac.unpaidPaise)}` : ""}${firstAc && firstAc.roomTotalCount > 1 ? ` (${firstAc.roomPaidCount}/${firstAc.roomTotalCount})` : ""}`}
                          className="h-5 px-2 text-[10px]"
                        />
                      ) : null}
                      {r.deposit.heldPaise > 0 ? (
                        <span className="rounded-full bg-muted px-2 py-0.5 font-semibold text-foreground">
                          Dep {formatINR(r.deposit.heldPaise)}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        )}
      </div>

      {/* Tenant Payment Detail Drawer */}
      <BottomSheet
        open={Boolean(selectedRow)}
        onClose={() => {
          setSelectedRow(null);
          setCashRentSub(null);
        }}
        title={selectedRow ? `${selectedRow.name} — Payment Breakdown` : "Tenant Payments"}
        subtitle={
          selectedRow
            ? `Room ${selectedRow.roomNumber}/${selectedRow.bedNumber}${selectedRow.buildingName ? ` · ${selectedRow.buildingName}` : ""}`
            : ""
        }
      >
        {selectedRow ? (
          stmtLoading ? (
            <SkeletonCard lines={4} />
          ) : statement ? (
            <div className="space-y-4">
              {/* Top KPI strip */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-muted/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground">Rent Collected (All Sources)</p>
                  <p className="tabular-nums text-sm font-bold text-success">
                    {formatINR(statement.summary.rentCollectedFromLedger ?? statement.summary.approvedPaymentsAmount)}
                  </p>
                </div>
                <div className="rounded-xl bg-muted/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground">Rent Outstanding</p>
                  <p className={`tabular-nums text-sm font-bold ${statement.summary.outstandingBalance > 0 ? "text-danger" : "text-success"}`}>
                    {formatINR(statement.summary.outstandingBalance)}
                  </p>
                </div>
                <div className="rounded-xl bg-muted/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground">AC Bill Unpaid</p>
                  <p className={`tabular-nums text-sm font-bold ${(statement.summary.acUnpaidPaise || 0) > 0 ? "text-danger" : "text-foreground"}`}>
                    {formatINR(statement.summary.acUnpaidPaise || 0)}
                    {(statement.summary.acPendingVerificationPaise || 0) > 0 ? (
                      <span className="ml-1 text-[10px] font-semibold text-info">
                        (+{formatINR(statement.summary.acPendingVerificationPaise)} in review)
                      </span>
                    ) : null}
                  </p>
                </div>
                <div className="rounded-xl bg-muted/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground">Deposit Held (Ledger)</p>
                  <p className="tabular-nums text-sm font-bold text-foreground">
                    {formatINR(statement.summary.netDepositBalance || 0)}
                  </p>
                </div>
              </div>

              {/* Rent Cycles */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Rent Cycles
                </h3>
                {(statement.subscriptions || []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No rent cycles yet.</p>
                ) : (
                  <div className="space-y-2">
                    {statement.subscriptions.slice().reverse().map((sub) => {
                      const out = sub.status === "CLOSED" ? 0 : Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0));
                      const hasPending = (statement.claims || []).some(
                        (c) => c.status === "PENDING" && String(c.subscriptionId) === String(sub._id)
                      );
                      const displaySt =
                        out <= 0 ? "PAID" : hasPending ? "PENDING_PROOF" : sub.paidAmount > 0 ? "PARTIAL" : sub.status === "OVERDUE" ? "OVERDUE" : "DUE";
                      return (
                        <div key={sub._id} className="rounded-xl border border-border bg-surface p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="font-bold text-foreground">{sub.billingMonth}</p>
                              <p className="tabular-nums text-[11px] text-muted-foreground">
                                Billed {formatINR(sub.totalAmount)} · Paid {formatINR(sub.paidAmount)}
                              </p>
                            </div>
                            <StatusPill status={displaySt} label={humanStatusLabel(displaySt)} className="h-5 px-2 text-[10px]" />
                          </div>
                          {isOwner && out > 0 ? (
                            <Button
                              variant="secondary"
                              onClick={() => {
                                setCashRentSub(sub);
                                setCashAmount(String(out / 100));
                                setCashMode("CASH");
                                setCashNote("");
                              }}
                              className="mt-2 min-h-[34px] w-full text-xs"
                            >
                              Record Cash / Direct Rent ({formatINR(out)})
                            </Button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Inline Direct Rent Form */}
              {cashRentSub ? (
                <form
                  onSubmit={handleDirectRentSubmit}
                  className="space-y-2.5 rounded-xl border border-primary/40 bg-primary-soft/30 p-3"
                >
                  <p className="text-xs font-bold text-foreground">
                    Record Direct Rent — {cashRentSub.billingMonth}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <NumberField
                      id="tp-cash-amt"
                      label="Amount (₹)"
                      placeholder="e.g. 7500"
                      min={1}
                      required
                      value={cashAmount}
                      onChange={(e) => setCashAmount(e.target.value)}
                    />
                    <SelectField
                      id="tp-cash-mode"
                      label="Mode"
                      value={cashMode}
                      onValueChange={setCashMode}
                      items={[
                        { value: "CASH", label: "Cash" },
                        { value: "UPI", label: "Direct UPI" },
                        { value: "BANK_TRANSFER", label: "Bank Transfer" },
                      ]}
                    />
                  </div>
                  <InputField
                    id="tp-cash-note"
                    label="Note (optional)"
                    value={cashNote}
                    onValueChange={setCashNote}
                    placeholder="e.g., Paid cash to Owner"
                  />
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => setCashRentSub(null)} className="flex-1">
                      Cancel
                    </Button>
                    <Button type="submit" loading={busyKey === `rent-${cashRentSub._id}`} className="flex-1">
                      Save Payment
                    </Button>
                  </div>
                </form>
              ) : null}

              {/* AC Electricity Shares */}
              <div className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  AC Electricity Shares
                </h3>
                {(statement.acBills || []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No AC room bills yet.</p>
                ) : (
                  <div className="space-y-2">
                    {statement.acBills.map((b) => (
                      <div key={b._id} className="rounded-xl border border-border bg-surface p-3 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-foreground">
                              Room {b.roomNumber} · {b.periodLabel}
                            </p>
                            <p className="tabular-nums text-[11px] text-muted-foreground">
                              Share {formatINR(b.mySharePaise)} of {formatINR(b.totalBillPaise)}
                              {b.roomTotalCount > 1 ? ` · Room ${b.roomPaidCount}/${b.roomTotalCount} paid` : ""}
                            </p>
                            {b.myShareStatus === "PAID" && b.paidByTenantName ? (
                              <p className="text-[11px] text-success">
                                Paid by {b.paidByTenantName}{b.receiptNumber ? ` (${b.receiptNumber})` : ""}
                              </p>
                            ) : null}
                          </div>
                          <StatusPill status={b.myShareStatus} label={humanStatusLabel(b.myShareStatus)} className="h-5 px-2 text-[10px]" />
                        </div>
                        {isOwner && b.myShareStatus === "UNPAID" ? (
                          <Button
                            variant="secondary"
                            loading={busyKey === `ac-${b._id}`}
                            onClick={() => handleMarkAcSharePaid(b, selectedRow.tenantId, selectedRow.name)}
                            className="mt-2 min-h-[34px] w-full text-xs"
                          >
                            Mark {selectedRow.name}&apos;s Share Paid (Cash)
                          </Button>
                        ) : b.myShareStatus === "PENDING_VERIFICATION" ? (
                          <p className="mt-2 rounded-lg bg-info-soft px-2.5 py-1.5 text-[11px] font-medium text-info">
                            Proof uploaded — review under Electricity → AC Payments.
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick Actions */}
              <SheetFooterBar>
                {selectedRow.whatsappUrl ? (
                  <a
                    href={selectedRow.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-success px-3 text-xs font-bold text-white"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    WhatsApp
                  </a>
                ) : null}
                <a
                  href={`/api/tenants/${selectedRow.tenantId}/statement?format=html`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-foreground hover:bg-muted"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Statement
                </a>
                <a
                  href={`/api/tenants/${selectedRow.tenantId}/statement?format=csv`}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-foreground hover:bg-muted"
                >
                  CSV
                </a>
              </SheetFooterBar>

              {/* Recent Ledger Entries */}
              {(statement.ledgerEntries || []).length > 0 ? (
                <div className="space-y-1.5 pt-1">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Recent Ledger History
                  </h3>
                  <div className="divide-y divide-border rounded-xl border border-border bg-surface px-3">
                    {statement.ledgerEntries.slice(-8).reverse().map((le) => (
                      <div key={le._id} className="flex items-center justify-between gap-2 py-2 text-[11px]">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{le.type.replace(/_/g, " ")}</p>
                          <p className="truncate text-muted-foreground">
                            {formatDateDDMMMYYYY(le.occurredAt)} · {le.description}
                          </p>
                        </div>
                        <span className={`tabular-nums shrink-0 font-bold ${le.direction === "CREDIT" ? "text-success" : "text-danger"}`}>
                          {le.direction === "CREDIT" ? "+" : "-"}{formatINR(le.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null
        ) : null}
      </BottomSheet>
    </PullToRefresh>
  );
}
