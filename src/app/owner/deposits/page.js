"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  PiggyBank,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/keyframery/badge";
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
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAvatar,
  AppTabs,
  AppTimeline,
  BottomSheet,
  Button,
  Card,
  DatePickerField,
  EmptyState,
  ErrorState,
  InputField,
  NumberField,
  RadioGroupField,
  SelectField,
  SkeletonCard,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import {
  formatDateDDMMMYYYY,
  formatINR,
  getTodayIstInputValue,
} from "@/lib/clientFormat.js";

export default function OwnerDepositsPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [buildings, setBuildings] = useState([]);
  const [buildingFilter, setBuildingFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Collect Pending Deposit sheet
  const [collectTarget, setCollectTarget] = useState(null);
  const [colAmount, setColAmount] = useState("");
  const [colMode, setColMode] = useState("UPI");
  const [colReceiver, setColReceiver] = useState("OWNER");
  const [colRef, setColRef] = useState("");
  const [colDate, setColDate] = useState(getTodayIstInputValue());
  const [colTerms, setColTerms] = useState("");
  const [colNote, setColNote] = useState("");
  const [colBusy, setColBusy] = useState(false);

  // Mark Pending Refund Paid sheet
  const [refundTarget, setRefundTarget] = useState(null);
  const [refMode, setRefMode] = useState("UPI");
  const [refUtr, setRefUtr] = useState("");
  const [refDate, setRefDate] = useState(getTodayIstInputValue());
  const [refNotes, setRefNotes] = useState("");
  const [refBusy, setRefBusy] = useState(false);

  useEffect(() => {
    apiFetch("/api/buildings")
      .then((res) => setBuildings(res.buildings || []))
      .catch(() => {});
  }, []);

  const loadDeposits = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (buildingFilter !== "ALL") qs.set("buildingId", buildingFilter);
      if (search.trim()) qs.set("search", search.trim());
      const res = await apiFetch(`/api/deposits?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err.message || "Could not load security deposits.");
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [buildingFilter, search, showToast]);

  useEffect(() => {
    loadDeposits();
  }, [loadDeposits]);

  const openCollectSheet = (rec) => {
    setCollectTarget(rec);
    setColAmount(String(Math.round((rec.pendingCollectionPaise || rec.agreedDepositPaise || 0) / 100)));
    setColMode("UPI");
    setColReceiver("OWNER");
    setColRef("");
    setColDate(getTodayIstInputValue());
    setColTerms(rec.depositTerms || "");
    setColNote("");
  };

  const handleCollectSubmit = async (e) => {
    e.preventDefault();
    if (!collectTarget) return;
    setColBusy(true);
    try {
      await apiFetch(`/api/deposits/${collectTarget.tenantId}/collect`, {
        method: "POST",
        body: {
          amountRupees: Number(colAmount),
          paymentMode: colMode,
          receivedBy: colReceiver,
          paymentRef: colRef.trim(),
          collectedDate: colDate,
          terms: colTerms.trim(),
          note: colNote.trim(),
        },
      });
      showToast(`Deposit of ₹${Number(colAmount).toLocaleString("en-IN")} recorded as HELD`);
      setCollectTarget(null);
      await loadDeposits();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setColBusy(false);
    }
  };

  const openRefundSheet = (rec) => {
    setRefundTarget(rec);
    setRefMode("UPI");
    setRefUtr("");
    setRefDate(getTodayIstInputValue());
    setRefNotes("");
  };

  const handleRefundSubmit = async (e) => {
    e.preventDefault();
    if (!refundTarget) return;
    setRefBusy(true);
    try {
      await apiFetch(`/api/deposits/${refundTarget.tenantId}/refund`, {
        method: "POST",
        body: {
          refundMode: refMode,
          refundUtr: refUtr.trim(),
          refundDate: refDate,
          notes: refNotes.trim(),
        },
      });
      showToast(
        `Refund of ${formatINR(refundTarget.refundPendingPaise)} marked PAID for ${refundTarget.name}`
      );
      setRefundTarget(null);
      await loadDeposits();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setRefBusy(false);
    }
  };

  const summary = data?.summary || {
    totalHeld: 0,
    heldCount: 0,
    totalPendingCollection: 0,
    pendingCollectionCount: 0,
    totalRefundPending: 0,
    refundPendingCount: 0,
    totalRefunded: 0,
    totalRetained: 0,
  };
  const allRecords = data?.records || [];
  const heldRecords = allRecords.filter((r) => r.depositStatus === "HELD");
  const pendingRecords = allRecords.filter(
    (r) => r.depositStatus === "PENDING_COLLECTION" || r.depositStatus === "REFUND_PENDING"
  );
  const settledRecords = allRecords.filter(
    (r) => r.depositStatus === "REFUNDED" || r.depositStatus === "FORFEITED"
  );
  const ledgerHistory = data?.ledgerHistory || [];

  const exportQuery = buildingFilter !== "ALL" ? `&buildingId=${encodeURIComponent(buildingFilter)}` : "";

  return (
    <>
      <div className="space-y-5">
        <PageHeader
          title="Security Deposits & Hold Fund"
          description="Separate ledger of refundable resident deposits — reconciled directly from SECURITY_DEPOSIT entries."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/deposits?format=csv${exportQuery}`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground shadow-xs transition hover:bg-muted"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                CSV
              </a>
              <a
                href={`/api/deposits?format=xlsx${exportQuery}`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover"
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                Export Excel
              </a>
            </div>
          }
        />

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="space-y-1">
            <div className="flex items-center justify-between gap-1 text-xs font-medium text-muted-foreground">
              <span>On Hold</span>
              <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
            </div>
            <p className="tabular-nums font-display text-xl font-bold text-success sm:text-2xl">
              {formatINR(summary.totalHeld)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {summary.heldCount} tenant{summary.heldCount === 1 ? "" : "s"}
            </p>
          </Card>

          <Card className="space-y-1">
            <div className="flex items-center justify-between gap-1 text-xs font-medium text-muted-foreground">
              <span>To Collect</span>
              <Clock className="h-4 w-4 text-warning" aria-hidden="true" />
            </div>
            <p className="tabular-nums font-display text-xl font-bold text-foreground sm:text-2xl">
              {formatINR(summary.totalPendingCollection)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {summary.pendingCollectionCount} pending collection
            </p>
          </Card>

          <Card className={`space-y-1 ${summary.totalRefundPending > 0 ? "border-warning/40 bg-warning-soft/30" : ""}`}>
            <div className="flex items-center justify-between gap-1 text-xs font-medium text-muted-foreground">
              <span>Refund Queue</span>
              <Wallet className="h-4 w-4 text-danger" aria-hidden="true" />
            </div>
            <p
              className={`tabular-nums font-display text-xl font-bold sm:text-2xl ${
                summary.totalRefundPending > 0 ? "text-danger" : "text-foreground"
              }`}
            >
              {formatINR(summary.totalRefundPending)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {summary.refundPendingCount} awaiting payout
            </p>
          </Card>

          <Card className="space-y-1">
            <div className="flex items-center justify-between gap-1 text-xs font-medium text-muted-foreground">
              <span>Refunded</span>
              <CheckCircle2 className="h-4 w-4 text-info" aria-hidden="true" />
            </div>
            <p className="tabular-nums font-display text-xl font-bold text-foreground sm:text-2xl">
              {formatINR(summary.totalRefunded)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Retained: {formatINR(summary.totalRetained)}
            </p>
          </Card>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full sm:max-w-xs">
            <InputField
              id="dep-search"
              name="search"
              aria-label="Search deposit records"
              clearable
              placeholder="Search tenant, phone, or room…"
              value={search}
              onValueChange={setSearch}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {buildings.length > 1 && (
              <div className="w-full sm:w-48">
                <SelectField
                  id="dep-building-filter"
                  name="buildingFilter"
                  value={buildingFilter}
                  onValueChange={(v) => setBuildingFilter(v || "ALL")}
                  items={[
                    { value: "ALL", label: `All Buildings (${buildings.length})` },
                    ...buildings.map((b) => ({
                      value: b._id,
                      label: `${b.code} — ${b.name}`,
                    })),
                  ]}
                />
              </div>
            )}
            <Button variant="secondary" onClick={loadDeposits} className="min-h-[40px] px-3 text-xs">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>

        {loading ? (
          <SkeletonCard lines={5} />
        ) : error ? (
          <ErrorState title="Could not load deposits" message={error} onRetry={loadDeposits} />
        ) : (
          <AppTabs
            defaultValue={pendingRecords.length > 0 ? "pending" : "held"}
            tabs={[
              {
                value: "held",
                label: `On Hold (${heldRecords.length})`,
                content: (
                  <Card className="space-y-3">
                    {heldRecords.length === 0 ? (
                      <EmptyState
                        icon={PiggyBank}
                        title="No security deposits currently held"
                        description="Deposits enabled during tenant onboarding appear here as separate on-hold funds."
                      />
                    ) : (
                      <>
                        <div className="hidden md:block">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Tenant</TableHead>
                                <TableHead>Location</TableHead>
                                <TableHead>Collected</TableHead>
                                <TableHead>Received Via</TableHead>
                                <TableHead>On Hold</TableHead>
                                <TableHead className="text-right">Statement</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {heldRecords.map((r) => (
                                <TableRow key={r.tenantId}>
                                  <TableCell>
                                    <div className="flex items-center gap-2.5">
                                      <AppAvatar name={r.name} sizeClass="h-8 w-8" />
                                      <div className="min-w-0">
                                        <p className="truncate font-semibold text-foreground">{r.name}</p>
                                        <p className="tabular-nums text-[11px] text-muted-foreground">
                                          {r.phone}
                                        </p>
                                      </div>
                                    </div>
                                    {r.depositTerms && (
                                      <p className="mt-1 max-w-xs truncate text-[11px] text-muted-foreground">
                                        Terms: {r.depositTerms}
                                      </p>
                                    )}
                                  </TableCell>
                                  <TableCell className="tabular-nums text-xs text-muted-foreground">
                                    {r.buildingName ? (
                                      <span className="block font-semibold text-foreground">
                                        {r.buildingName}
                                      </span>
                                    ) : null}
                                    Room {r.roomNumber || "-"} · Bed {r.bedNumber || "-"}
                                  </TableCell>
                                  <TableCell className="tabular-nums text-xs text-muted-foreground">
                                    {r.depositCollectedAt
                                      ? formatDateDDMMMYYYY(r.depositCollectedAt)
                                      : "Legacy"}
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    <div className="flex flex-wrap items-center gap-1">
                                      {r.depositPaymentMode && (
                                        <Badge variant="secondary" className="text-[10px]">
                                          {r.depositPaymentMode}
                                        </Badge>
                                      )}
                                      {r.depositReceivedBy && (
                                        <Badge variant="secondary" className="text-[10px]">
                                          By {r.depositReceivedBy}
                                        </Badge>
                                      )}
                                    </div>
                                    {r.depositPaymentRef && (
                                      <p className="tabular-nums mt-0.5 text-[11px] text-muted-foreground">
                                        Ref: {r.depositPaymentRef}
                                      </p>
                                    )}
                                  </TableCell>
                                  <TableCell className="tabular-nums font-bold text-success">
                                    {formatINR(r.netHeldPaise)}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <a
                                      href={`/api/tenants/${r.tenantId}/statement?format=html`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                    >
                                      <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                                      Statement
                                    </a>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>

                        <div className="grid gap-3 md:hidden">
                          {heldRecords.map((r) => (
                            <div
                              key={r.tenantId}
                              className="space-y-2 rounded-xl border border-border bg-background/50 p-3.5 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate font-display text-sm font-bold text-foreground">
                                    {r.name}
                                  </p>
                                  <p className="tabular-nums text-muted-foreground">
                                    Room {r.roomNumber || "-"} · Bed {r.bedNumber || "-"}
                                    {r.buildingName ? ` · ${r.buildingName}` : ""}
                                  </p>
                                </div>
                                <StatusPill status="HELD" />
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                                <span className="tabular-nums text-sm font-bold text-success">
                                  {formatINR(r.netHeldPaise)} held
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  {[r.depositPaymentMode, r.depositReceivedBy && `by ${r.depositReceivedBy}`]
                                    .filter(Boolean)
                                    .join(" · ") || "On hold"}
                                </span>
                              </div>
                              {r.depositTerms && (
                                <p className="text-[11px] text-muted-foreground">
                                  Terms: {r.depositTerms}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </Card>
                ),
              },
              {
                value: "pending",
                label: `Action Needed (${pendingRecords.length})`,
                content: (
                  <Card className="space-y-3">
                    {pendingRecords.length === 0 ? (
                      <EmptyState
                        icon={CheckCircle2}
                        title="No pending deposit actions"
                        description="No deposits awaiting collection or checkout refund payouts."
                      />
                    ) : (
                      <div className="divide-y divide-border">
                        {pendingRecords.map((r) => {
                          const isRefund = r.depositStatus === "REFUND_PENDING";
                          return (
                            <div
                              key={r.tenantId}
                              className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-display text-sm font-bold text-foreground">
                                    {r.name}
                                  </span>
                                  <StatusPill status={r.depositStatus} />
                                </div>
                                <p className="tabular-nums text-muted-foreground">
                                  {r.phone} · Room {r.roomNumber || "-"} Bed {r.bedNumber || "-"}
                                  {r.buildingName ? ` · ${r.buildingName}` : ""}
                                </p>
                                {isRefund && r.checkoutSettlement?.receiptNumber && (
                                  <p className="tabular-nums text-[11px] text-muted-foreground">
                                    Checkout {r.checkoutSettlement.receiptNumber} · Net Refund{" "}
                                    <strong className="text-danger">
                                      {formatINR(r.refundPendingPaise)}
                                    </strong>
                                  </p>
                                )}
                                {!isRefund && (
                                  <p className="tabular-nums text-[11px] text-muted-foreground">
                                    Agreed at onboarding:{" "}
                                    <strong className="text-foreground">
                                      {formatINR(r.pendingCollectionPaise)}
                                    </strong>
                                  </p>
                                )}
                              </div>
                              {isRefund ? (
                                <Button onClick={() => openRefundSheet(r)} className="text-xs">
                                  Mark Refund Paid ({formatINR(r.refundPendingPaise)})
                                </Button>
                              ) : (
                                <Button
                                  variant="secondary"
                                  onClick={() => openCollectSheet(r)}
                                  className="text-xs"
                                >
                                  Record Collected ({formatINR(r.pendingCollectionPaise)})
                                </Button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                ),
              },
              {
                value: "history",
                label: `Ledger (${ledgerHistory.length})`,
                content: (
                  <Card className="space-y-4">
                    {settledRecords.length > 0 && (
                      <div className="flex flex-wrap gap-2 border-b border-border pb-3 text-xs text-muted-foreground">
                        <span>{settledRecords.length} settled deposit account(s)</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          Total Refunded: <strong>{formatINR(summary.totalRefunded)}</strong>
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                          Retained for Dues/Damages: <strong>{formatINR(summary.totalRetained)}</strong>
                        </span>
                      </div>
                    )}
                    {ledgerHistory.length === 0 ? (
                      <EmptyState
                        icon={Receipt}
                        title="No deposit ledger entries yet"
                        description="Every collected deposit, deduction adjustment, and refund appears immutably here."
                      />
                    ) : (
                      <AppTimeline
                        ariaLabel="Security deposit immutable ledger"
                        items={ledgerHistory.map((e) => ({
                          id: e._id,
                          title: (
                            <span className="inline-flex flex-wrap items-center gap-2">
                              <span className="tabular-nums">{e.txRef}</span>
                              <StatusPill status={e.type} />
                              <span className="font-normal text-muted-foreground">
                                {e.tenantName}
                              </span>
                            </span>
                          ),
                          time: formatDateDDMMMYYYY(e.occurredAt),
                          dateTime: e.occurredAt,
                          description: e.description,
                          tone: e.direction === "CREDIT" ? "success" : "danger",
                          trailing: (
                            <span
                              className={`tabular-nums text-sm font-bold ${
                                e.direction === "CREDIT" ? "text-success" : "text-danger"
                              }`}
                            >
                              {e.direction === "CREDIT" ? "+" : "−"}
                              {formatINR(e.amount)}
                            </span>
                          ),
                        }))}
                      />
                    )}
                  </Card>
                ),
              },
            ]}
          />
        )}
      </div>

      {/* Record Pending Deposit Collected */}
      <BottomSheet
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title={collectTarget ? `Record Deposit — ${collectTarget.name}` : "Record Deposit"}
        subtitle="Adds an immutable DEPOSIT_RECEIPT CREDIT into SECURITY_DEPOSIT ledger."
      >
        <form onSubmit={handleCollectSubmit} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <NumberField
              id="col-amt"
              name="amountRupees"
              label="Amount Received (INR)"
              min={1}
              step={100}
              value={colAmount}
              onChange={(e) => setColAmount(e.target.value)}
              required
            />
            <DatePickerField
              id="col-date"
              name="collectedDate"
              label="Received Date"
              value={colDate}
              onValueChange={setColDate}
            />
          </div>
          <RadioGroupField
            label="Payment Mode"
            name="colMode"
            value={colMode}
            onValueChange={setColMode}
            options={[
              { value: "UPI", label: "UPI" },
              { value: "CASH", label: "Cash" },
              { value: "BANK_TRANSFER", label: "Bank Transfer" },
            ]}
          />
          <RadioGroupField
            label="Received By"
            name="colReceiver"
            value={colReceiver}
            onValueChange={setColReceiver}
            options={[
              { value: "OWNER", label: "Owner" },
              { value: "WARDEN", label: "Warden" },
            ]}
          />
          <InputField
            id="col-ref"
            name="paymentRef"
            label="UTR / Reference (optional)"
            value={colRef}
            onValueChange={setColRef}
          />
          <TextareaField
            id="col-terms"
            name="terms"
            label="Agreed Refund Terms (optional)"
            rows={2}
            value={colTerms}
            onValueChange={setColTerms}
          />
          <InputField
            id="col-note"
            name="note"
            label="Internal Note (optional)"
            value={colNote}
            onValueChange={setColNote}
          />
          <Button type="submit" loading={colBusy} className="w-full">
            Confirm Deposit Collected
          </Button>
        </form>
      </BottomSheet>

      {/* Mark Pending Refund Paid (Owner-only) */}
      <BottomSheet
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={refundTarget ? `Mark Refund Paid — ${refundTarget.name}` : "Mark Refund Paid"}
        subtitle={
          refundTarget
            ? `Record payout of ${formatINR(refundTarget.refundPendingPaise)} to close this deposit.`
            : ""
        }
      >
        <form onSubmit={handleRefundSubmit} className="space-y-3.5">
          <div className="rounded-xl border border-success/25 bg-success-soft/60 p-3 text-xs">
            <span className="text-muted-foreground">Net Refund Payable: </span>
            <strong className="tabular-nums text-sm text-success">
              {formatINR(refundTarget?.refundPendingPaise || 0)}
            </strong>
          </div>
          <DatePickerField
            id="ref-date"
            name="refundDate"
            label="Refund Paid Date"
            value={refDate}
            onValueChange={setRefDate}
          />
          <RadioGroupField
            label="Refund Mode"
            name="refMode"
            value={refMode}
            onValueChange={setRefMode}
            options={[
              { value: "UPI", label: "UPI" },
              { value: "CASH", label: "Cash" },
              { value: "BANK_TRANSFER", label: "Bank Transfer" },
            ]}
          />
          <InputField
            id="ref-utr"
            name="refundUtr"
            label="Refund UTR / Reference (optional)"
            value={refUtr}
            onValueChange={setRefUtr}
          />
          <TextareaField
            id="ref-notes"
            name="notes"
            label="Payout Notes (optional)"
            rows={2}
            value={refNotes}
            onValueChange={setRefNotes}
          />
          <Button type="submit" loading={refBusy} className="w-full">
            Confirm Refund Paid
          </Button>
        </form>
      </BottomSheet>
    </>
  );
}
