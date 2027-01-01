"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, CheckCircle2, Plus, Wallet, X } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppPagination,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FileInputField,
  InputField,
  NumberField,
  RadioGroupField,
  SelectField,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import { createExpenseSchema, validateSchema } from "@/lib/clientValidation.js";
import { formatDateDDMMMYYYY, formatINR, getCurrentMonthIst } from "@/lib/clientFormat.js";

const PAGE_SIZE = 8;

export function ExpensesManager({ role = "OWNER" }) {
  const { showToast } = useToast();
  const [expenses, setExpenses] = useState([]);
  const [cashData, setCashData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [page, setPage] = useState(1);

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
    } catch (err) {
      setLoadError(err.message || "Could not load expenses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
          idempotencyKey: settleKey || `stl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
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
  const pageCount = Math.max(1, Math.ceil(expenses.length / PAGE_SIZE));
  const pagedExpenses = expenses.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Expenses & Warden Petty Cash"
        description="Verified-only Warden cash balance calculation and expense approvals"
        actions={
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Record Expense
          </Button>
        }
      />

      {loading ? (
        <SkeletonCard lines={4} />
      ) : loadError ? (
        <ErrorState title="Could not load expenses" message={loadError} onRetry={loadData} />
      ) : (
        <>
          {pos && (
            <Card className="border-primary/15 bg-gradient-to-br from-surface to-primary-soft/50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Verified Warden Cash Position
                  </p>
                  <p className="tabular-nums mt-1 font-display text-2xl font-bold text-foreground">
                    {formatINR(pos.cashPosition)}
                  </p>
                </div>
                {role === "OWNER" && pos.cashPosition > 0 && (
                  <Button variant="success" onClick={() => setSettleOpen(true)}>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Mark Settled
                  </Button>
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-surface/90 p-3 text-xs">
                <div>
                  <span className="text-muted-foreground">Warden QR In</span>
                  <p className="tabular-nums font-semibold text-success">
                    {formatINR(pos.approvedWardenCollections)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Approved Out</span>
                  <p className="tabular-nums font-semibold text-danger">
                    {formatINR(pos.approvedWardenExpenses)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Settled</span>
                  <p className="tabular-nums font-semibold text-foreground">
                    {formatINR(pos.recordedSettlements)}
                  </p>
                </div>
              </div>
            </Card>
          )}

          {expenses.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No expenses recorded"
              description="Tap Record Expense to log maintenance, mess, or utility bills."
            />
          ) : (
            <div className="space-y-3">
              {pagedExpenses.map((exp) => (
                <Card key={exp._id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="tabular-nums text-base font-bold text-foreground">
                        {formatINR(exp.amount)}
                      </p>
                      <p className="text-xs font-semibold text-foreground">
                        {exp.category.replace(/_/g, " ")} · {exp.paidFrom.replace(/_/g, " ")}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">{exp.note}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {formatDateDDMMMYYYY(exp.createdAt)} · By {exp.loggedBy?.name || "Staff"}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StatusPill status={exp.approvalStatus} />
                      {exp.isSettledWithOwner && (
                        <span className="text-[11px] font-semibold text-success">Settled</span>
                      )}
                    </div>
                  </div>
                  {exp.billPhotoUrl && (
                    <a
                      href={exp.billPhotoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-block text-xs font-semibold text-primary hover:underline"
                    >
                      View Bill Photo
                    </a>
                  )}
                  {role === "OWNER" && exp.approvalStatus === "PENDING" && (
                    <div className="mt-3 flex gap-2 border-t border-border pt-2.5">
                      <Button
                        variant="success"
                        className="flex-1"
                        loading={busyId === exp._id}
                        disabled={Boolean(busyId)}
                        onClick={() => setApproveTarget(exp)}
                      >
                        <Check className="h-4 w-4" aria-hidden="true" /> Approve
                      </Button>
                      <Button
                        variant="danger"
                        className="flex-1"
                        disabled={Boolean(busyId)}
                        onClick={() => {
                          setRejectTarget(exp);
                          setRejectReason("");
                        }}
                      >
                        <X className="h-4 w-4" aria-hidden="true" /> Reject
                      </Button>
                    </div>
                  )}
                </Card>
              ))}

              <AppPagination
                page={page}
                pageCount={pageCount}
                onPageChange={setPage}
                ariaLabel="Expenses pagination"
              />
            </div>
          )}
        </>
      )}

      <BottomSheet open={addOpen} onClose={() => setAddOpen(false)} title="Record Expense">
        <form onSubmit={handleAddExpense} className="space-y-3.5">
          <NumberField
            id="exp-amt"
            name="amountRupees"
            label="Amount (INR)"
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
          <SelectField
            id="exp-cat"
            name="category"
            label="Category"
            value={category}
            onValueChange={setCategory}
            items={[
              { value: "MAINTENANCE", label: "MAINTENANCE" },
              { value: "WATER_UTILITIES", label: "WATER & UTILITIES" },
              { value: "GROCERIES_MESS", label: "GROCERIES / MESS" },
              { value: "HOUSEKEEPING", label: "HOUSEKEEPING" },
              { value: "OTHER", label: "OTHER" },
            ]}
          />
          <RadioGroupField
            label="Paid From"
            name="paidFrom"
            value={paidFrom}
            onValueChange={setPaidFrom}
            options={
              role === "OWNER"
                ? [
                    { value: "WARDEN_CASH", label: "Warden Cash" },
                    { value: "OWNER_DIRECT", label: "Owner Direct" },
                    { value: "PG_BANK", label: "PG Bank" },
                  ]
                : [{ value: "WARDEN_CASH", label: "Warden Cash" }]
            }
          />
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
          <Button type="submit" loading={submitting} className="w-full">
            Save Expense
          </Button>
        </form>
      </BottomSheet>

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
            value={settleRef}
            onValueChange={setSettleRef}
          />
          <InputField
            id="stl-note"
            name="note"
            label="Note"
            value={settleNote}
            onValueChange={setSettleNote}
          />
          <Button type="submit" variant="success" loading={submitting} className="w-full">
            Confirm Settlement
          </Button>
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
          <Button
            type="submit"
            variant="danger"
            loading={Boolean(rejectTarget && busyId === rejectTarget._id)}
            className="w-full"
          >
            Confirm Rejection
          </Button>
        </form>
      </BottomSheet>
    </div>
  );
}
