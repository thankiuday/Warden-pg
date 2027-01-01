"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Droplets,
  Eye,
  Plus,
  ShoppingBasket,
  Sparkles,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  BottomSheet,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FileInputField,
  InputField,
  NumberField,
  RadioGroupField,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  FabButton,
  FeedSkeleton,
  GroupedListSection,
  HorizontalChipRail,
  MediaPreviewSheet,
  PassbookRow,
  PullToRefresh,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { createExpenseSchema, validateSchema } from "@/lib/clientValidation.js";
import { formatDateDDMMMYYYY, formatINR, getCurrentMonthIst } from "@/lib/clientFormat.js";

const LOAD_STEP = 12;

const CATEGORY_META = {
  MAINTENANCE: { label: "Maintenance", icon: Wrench },
  WATER_UTILITIES: { label: "Utilities", icon: Droplets },
  GROCERIES_MESS: { label: "Mess", icon: ShoppingBasket },
  HOUSEKEEPING: { label: "Cleaning", icon: Sparkles },
  OTHER: { label: "Other", icon: Wallet },
};

const QUICK_AMOUNTS = ["100", "250", "500", "1000"];

export function ExpensesManager({ role = "OWNER", stickyTopClass }) {
  const { showToast } = useToast();
  const [expenses, setExpenses] = useState([]);
  const [cashData, setCashData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [visibleCount, setVisibleCount] = useState(LOAD_STEP);

  const [detailExpense, setDetailExpense] = useState(null);
  const [previewPhoto, setPreviewPhoto] = useState(null);

  const [addOpen, setAddOpen] = useState(false);
  const [amountRupees, setAmountRupees] = useState("");
  const [category, setCategory] = useState("MAINTENANCE");
  const [paidFrom, setPaidFrom] = useState("WARDEN_CASH");
  const [note, setNote] = useState("");
  const [billFile, setBillFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [expErrors, setExpErrors] = useState({});

  const [settleOpen, setSettleOpen] = useState(false);
  const [settleAmount, setSettleAmount] = useState("");
  const [settleRef, setSettleRef] = useState("");
  const [settleNote, setSettleNote] = useState("");
  const [settleKey, setSettleKey] = useState("");

  const [busyId, setBusyId] = useState(null);
  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");

  useEffect(() => {
    if (settleOpen) {
      setSettleKey(`stl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    }
  }, [settleOpen]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [expRes, wcRes] = await Promise.all([
        apiFetch("/api/expenses"),
        apiFetch("/api/warden-cash"),
      ]);
      setExpenses(expRes.expenses || []);
      setCashData(wcRes);
      if (wcRes?.position?.cashPosition > 0) {
        setSettleAmount(String(wcRes.position.cashPosition / 100));
      }
      setVisibleCount(LOAD_STEP);
    } catch (err) {
      setLoadError(err.message || "Could not load expenses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    const map = { ALL: expenses.length, PENDING: 0, APPROVED: 0, REJECTED: 0 };
    for (const exp of expenses) {
      if (exp.approvalStatus in map) map[exp.approvalStatus] += 1;
    }
    return map;
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    if (statusFilter === "ALL") return expenses;
    return expenses.filter((e) => e.approvalStatus === statusFilter);
  }, [expenses, statusFilter]);

  const displayedExpenses = filteredExpenses.slice(0, visibleCount);
  const remaining = Math.max(0, filteredExpenses.length - displayedExpenses.length);

  // Group expenses by formatted date for crisp bank-statement scanability
  const groupedByDate = useMemo(() => {
    const groups = [];
    const indexByLabel = new Map();
    for (const exp of displayedExpenses) {
      const label = formatDateDDMMMYYYY(exp.createdAt);
      if (!indexByLabel.has(label)) {
        indexByLabel.set(label, groups.length);
        groups.push({ label, items: [] });
      }
      groups[indexByLabel.get(label)].items.push(exp);
    }
    return groups;
  }, [displayedExpenses]);

  const handleAddExpense = async (e) => {
    e.preventDefault();
    const check = validateSchema(createExpenseSchema, {
      billingMonth: getCurrentMonthIst(),
      amountRupees,
      category,
      paidFrom,
      note: note.trim(),
    });
    if (!check.valid) {
      setExpErrors(check.errors);
      showToast(Object.values(check.errors)[0], "error");
      return;
    }
    setExpErrors({});
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("billingMonth", getCurrentMonthIst());
      fd.append("amountRupees", amountRupees);
      fd.append("category", category);
      fd.append("paidFrom", paidFrom);
      fd.append("note", note.trim());
      if (billFile) fd.append("billPhoto", billFile);

      await apiFetch("/api/expenses", { method: "POST", body: fd });
      showToast("Expense recorded");
      setAddOpen(false);
      setAmountRupees("");
      setNote("");
      setBillFile(null);
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (id, decision, reason = "") => {
    setBusyId(id);
    try {
      await apiFetch(`/api/expenses/${id}`, {
        method: "PATCH",
        body: {
          decision,
          rejectionReason:
            decision === "REJECT"
              ? reason.trim() || "Rejected by Owner during review"
              : "",
        },
      });
      showToast(`Expense ${decision.toLowerCase()}d`);
      setApproveTarget(null);
      setRejectTarget(null);
      setDetailExpense(null);
      setRejectReason("");
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleSettle = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch("/api/warden-cash/settle", {
        method: "POST",
        body: {
          amountRupees: Number(settleAmount),
          referenceNumber: settleRef.trim() || undefined,
          idempotencyKey:
            settleKey || `stl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
          note: settleNote.trim(),
        },
      });
      showToast("Warden cash marked settled");
      setSettleOpen(false);
      setSettleRef("");
      setSettleNote("");
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const pos = cashData?.position;

  return (
    <PullToRefresh onRefresh={loadData}>
      <div className="space-y-3.5 pb-16 lg:pb-0">
        <PageHeader
          title="Expenses & Warden Petty Cash"
          description="Verified-only Warden cash balance calculation and expense approvals"
          hideActionsOnMobile
          actions={
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Record Expense
            </Button>
          }
        />

        {loading ? (
          <FeedSkeleton rows={5} withChips />
        ) : loadError ? (
          <ErrorState title="Could not load expenses" message={loadError} onRetry={loadData} />
        ) : (
          <>
            {/* Compact Hero Cash Position Card */}
            {pos && (
              <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 p-4 text-white shadow-elevated sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-200">
                      Verified Warden Cash
                    </p>
                    <p className="tabular-nums mt-0.5 font-display text-2xl font-bold sm:text-3xl">
                      {formatINR(pos.cashPosition)}
                    </p>
                  </div>
                  {role === "OWNER" && pos.cashPosition > 0 && (
                    <button
                      type="button"
                      onClick={() => setSettleOpen(true)}
                      className="tap-press inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-slate-900 shadow-sm hover:bg-indigo-50"
                    >
                      <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                      Mark Settled
                    </button>
                  )}
                </div>
                <div className="mt-3.5 grid grid-cols-3 divide-x divide-white/15 rounded-2xl bg-white/10 py-2.5 text-center backdrop-blur-sm">
                  <div className="px-2">
                    <span className="block text-[10px] font-medium text-indigo-200">QR In</span>
                    <p className="tabular-nums mt-0.5 text-xs font-bold text-emerald-300">
                      {formatINR(pos.approvedWardenCollections)}
                    </p>
                  </div>
                  <div className="px-2">
                    <span className="block text-[10px] font-medium text-indigo-200">Cash Out</span>
                    <p className="tabular-nums mt-0.5 text-xs font-bold text-rose-300">
                      {formatINR(pos.approvedWardenExpenses)}
                    </p>
                  </div>
                  <div className="px-2">
                    <span className="block text-[10px] font-medium text-indigo-200">Settled</span>
                    <p className="tabular-nums mt-0.5 text-xs font-bold text-white">
                      {formatINR(pos.recordedSettlements)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Sticky Status Filter Rail */}
            <HorizontalChipRail
              sticky
              stickyTopClass={stickyTopClass}
              ariaLabel="Filter expenses"
              value={statusFilter}
              onChange={(v) => {
                setStatusFilter(v || "ALL");
                setVisibleCount(LOAD_STEP);
              }}
              options={[
                { value: "ALL", label: "All", count: counts.ALL },
                { value: "PENDING", label: "Pending", count: counts.PENDING, urgent: true },
                { value: "APPROVED", label: "Approved", count: counts.APPROVED },
                { value: "REJECTED", label: "Rejected", count: counts.REJECTED },
              ]}
            />

            {filteredExpenses.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title="No expenses found"
                description="Tap + Expense to log maintenance, mess, or utility bills."
              />
            ) : (
              <div className="space-y-4">
                {groupedByDate.map((group) => (
                  <GroupedListSection key={group.label} title={group.label}>
                    {group.items.map((exp) => {
                      const meta = CATEGORY_META[exp.category] || CATEGORY_META.OTHER;
                      return (
                        <PassbookRow
                          key={exp._id}
                          direction="out"
                          icon={meta.icon}
                          title={exp.note || meta.label}
                          subtitle={`${meta.label} · ${exp.paidFrom.replace(/_/g, " ")} · ${exp.loggedBy?.name || "Staff"}`}
                          amountText={`-${formatINR(exp.amount)}`}
                          status={exp.approvalStatus}
                          onClick={() => setDetailExpense(exp)}
                        />
                      );
                    })}
                  </GroupedListSection>
                ))}

                {remaining > 0 && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((n) => n + LOAD_STEP)}
                    className="tap-press flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-border bg-surface text-xs font-bold text-foreground shadow-card hover:bg-muted"
                  >
                    Show more ({remaining} remaining)
                  </button>
                )}
              </div>
            )}
          </>
        )}

        <FabButton
          icon={Plus}
          label="Expense"
          onClick={() => setAddOpen(true)}
          className="lg:hidden"
        />

        {/* Expense Detail Sheet */}
        <BottomSheet
          open={Boolean(detailExpense)}
          onClose={() => setDetailExpense(null)}
          title={detailExpense ? formatINR(detailExpense.amount) : "Expense"}
          subtitle={
            detailExpense
              ? `${(CATEGORY_META[detailExpense.category]?.label || detailExpense.category)} · ${formatDateDDMMMYYYY(detailExpense.createdAt)}`
              : ""
          }
        >
          {detailExpense && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl bg-muted/60 px-3.5 py-2.5 text-xs">
                <span className="font-medium text-muted-foreground">Status</span>
                <StatusPill status={detailExpense.approvalStatus} />
              </div>

              <div className="space-y-2 rounded-2xl border border-border/80 bg-surface p-3.5 text-xs divide-y divide-border/60">
                <div className="flex justify-between gap-3 pb-2">
                  <span className="text-muted-foreground">Description</span>
                  <span className="text-right font-semibold text-foreground">{detailExpense.note}</span>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-muted-foreground">Paid From</span>
                  <span className="font-semibold text-foreground">
                    {detailExpense.paidFrom.replace(/_/g, " ")}
                  </span>
                </div>
                <div className="flex justify-between gap-3 pt-2">
                  <span className="text-muted-foreground">Logged By</span>
                  <span className="font-semibold text-foreground">
                    {detailExpense.loggedBy?.name || "Staff"}
                  </span>
                </div>
              </div>

              {detailExpense.rejectionReason && (
                <p className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger">
                  Rejected: {detailExpense.rejectionReason}
                </p>
              )}

              {detailExpense.billPhotoUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewPhoto({
                      src: detailExpense.billPhotoUrl,
                      title: `Bill · ${formatINR(detailExpense.amount)}`,
                      subtitle: detailExpense.note,
                    })
                  }
                  className="tap-press flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-background py-3 text-xs font-bold text-primary hover:bg-primary-soft"
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  View Bill Photo
                </button>
              )}

              {role === "OWNER" && detailExpense.approvalStatus === "PENDING" && (
                <SheetFooterBar>
                  <Button
                    variant="danger"
                    className="flex-1"
                    disabled={Boolean(busyId)}
                    onClick={() => {
                      const target = detailExpense;
                      setDetailExpense(null);
                      setRejectTarget(target);
                      setRejectReason("");
                    }}
                  >
                    <X className="h-4 w-4" aria-hidden="true" /> Reject
                  </Button>
                  <Button
                    variant="success"
                    className="flex-1"
                    loading={busyId === detailExpense._id}
                    onClick={() => {
                      const target = detailExpense;
                      setDetailExpense(null);
                      setApproveTarget(target);
                    }}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" /> Approve
                  </Button>
                </SheetFooterBar>
              )}
            </div>
          )}
        </BottomSheet>

        {/* Add Expense Sheet */}
        <BottomSheet open={addOpen} onClose={() => setAddOpen(false)} title="Record Expense">
          <form onSubmit={handleAddExpense} className="space-y-3.5">
            <div className="space-y-2">
              <NumberField
                id="exp-amt"
                name="amountRupees"
                label="Amount (INR)"
                placeholder="e.g. 1200"
                min={1}
                step={1}
                value={amountRupees}
                error={expErrors.amountRupees}
                onChange={(e) => {
                  setExpErrors((prev) => ({ ...prev, amountRupees: undefined }));
                  setAmountRupees(e.target.value);
                }}
                required
              />
              <div className="flex flex-wrap gap-1.5">
                {QUICK_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      setExpErrors((prev) => ({ ...prev, amountRupees: undefined }));
                      setAmountRupees(amt);
                    }}
                    className={`tap-press tabular-nums rounded-full border px-3 py-1.5 text-xs font-semibold ${
                      String(amountRupees) === amt
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-background text-foreground"
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-foreground">Category</span>
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(CATEGORY_META).map(([key, meta]) => {
                  const Icon = meta.icon;
                  const active = category === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategory(key)}
                      className={`tap-press flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl border p-2 text-[11px] font-semibold transition ${
                        active
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-foreground/80 hover:bg-muted/60"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {role === "OWNER" ? (
              <RadioGroupField
                label="Paid From"
                name="paidFrom"
                value={paidFrom}
                onValueChange={setPaidFrom}
                options={[
                  { value: "WARDEN_CASH", label: "Warden Cash" },
                  { value: "OWNER_DIRECT", label: "Owner Direct" },
                  { value: "PG_BANK", label: "PG Bank" },
                ]}
              />
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary">
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                Paid from Warden Cash
              </div>
            )}

            <InputField
              id="exp-note"
              name="note"
              label="Description"
              placeholder="e.g. Plumber repair for Room 202"
              value={note}
              error={expErrors.note}
              onValueChange={(v) => {
                setExpErrors((prev) => ({ ...prev, note: undefined }));
                setNote(v);
              }}
              required
            />
            <FileInputField
              id="exp-bill"
              name="billPhoto"
              label="Bill Photo (optional)"
              accept="image/*"
              onFileChange={setBillFile}
            />
            <SheetFooterBar>
              <Button type="submit" loading={submitting} className="w-full">
                Save Expense
              </Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>

        {/* Settle Cash Sheet */}
        <BottomSheet
          open={settleOpen}
          onClose={() => setSettleOpen(false)}
          title="Settle Warden Cash"
          subtitle="Creates an immutable settlement record & ledger debit"
        >
          <form onSubmit={handleSettle} className="space-y-3.5">
            <NumberField
              id="stl-amt"
              name="amountRupees"
              label="Settlement Amount (INR)"
              placeholder="e.g. 5000"
              min={1}
              step={100}
              value={settleAmount}
              onChange={(e) => setSettleAmount(e.target.value)}
              required
            />
            <InputField
              id="stl-ref"
              name="referenceNumber"
              label="Handover / Transfer Reference (optional)"
              placeholder="e.g. Cash handover or UPI UTR"
              value={settleRef}
              onValueChange={setSettleRef}
            />
            <InputField
              id="stl-note"
              name="note"
              label="Note"
              placeholder="e.g. Monthly cash handover from warden"
              value={settleNote}
              onValueChange={setSettleNote}
            />
            <SheetFooterBar>
              <Button type="submit" variant="success" loading={submitting} className="w-full">
                Confirm Settlement
              </Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>

        <ConfirmDialog
          open={Boolean(approveTarget)}
          onClose={() => setApproveTarget(null)}
          onConfirm={() => approveTarget && handleDecision(approveTarget._id, "APPROVE")}
          loading={Boolean(approveTarget && busyId === approveTarget._id)}
          variant="primary"
          confirmLabel="Approve Expense"
          title="Approve Expense?"
          message={
            approveTarget
              ? `Approve ${formatINR(approveTarget.amount)} (${approveTarget.category.replace(/_/g, " ")}) paid from ${approveTarget.paidFrom.replace(/_/g, " ")}? This updates the Warden cash balance.`
              : ""
          }
        />

        <BottomSheet
          open={Boolean(rejectTarget)}
          onClose={() => {
            setRejectTarget(null);
            setRejectReason("");
          }}
          title="Reject Expense"
          subtitle={
            rejectTarget
              ? `${formatINR(rejectTarget.amount)} · ${rejectTarget.category.replace(/_/g, " ")}`
              : undefined
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (rejectTarget) handleDecision(rejectTarget._id, "REJECT", rejectReason);
            }}
            className="space-y-3.5"
          >
            <InputField
              id="exp-reject-reason"
              name="rejectionReason"
              label="Rejection Reason (optional)"
              placeholder="e.g. Missing bill photo or duplicate entry"
              value={rejectReason}
              onValueChange={setRejectReason}
            />
            <SheetFooterBar>
              <Button
                type="submit"
                variant="danger"
                loading={Boolean(rejectTarget && busyId === rejectTarget._id)}
                className="w-full"
              >
                Confirm Rejection
              </Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>

        <MediaPreviewSheet
          open={Boolean(previewPhoto)}
          onClose={() => setPreviewPhoto(null)}
          src={previewPhoto?.src}
          title={previewPhoto?.title || "Bill Photo"}
          subtitle={previewPhoto?.subtitle}
        />
      </div>
    </PullToRefresh>
  );
}
