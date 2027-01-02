"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/keyframery/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/keyframery/table";
import { Toolbar } from "@/components/keyframery/toolbar";
import { CalendarClock, CheckCheck, FileBarChart2, Mail, Pencil, PiggyBank, Plus, QrCode, RefreshCw, RotateCcw, Send, Trash2, Wallet, Zap } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { ClaimsVerifier } from "@/components/features/ClaimsVerifier.jsx";
import { TenantPaymentMatrix } from "@/components/features/TenantPaymentMatrix.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { upiReceiverSchema, validateSchema } from "@/lib/clientValidation.js";
import {
  AppSegmentedControl,
  AppTabs,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  FileInputField,
  InputField,
  RadioGroupField,
  StatusPill,
  SwitchField,
} from "@/components/ui/Primitives.jsx";
import {
  formatDateDDMMMYYYY,
  formatDateTimeIST,
  formatINR,
} from "@/lib/clientFormat.js";

export default function OwnerBillingPage() {
  const { showToast } = useToast();
  const [receivers, setReceivers] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [emailLogs, setEmailLogs] = useState([]);
  const [emailSummary, setEmailSummary] = useState({ total: 0, SENT: 0, PENDING: 0, FAILED: 0, DEAD: 0 });
  const [emailFilter, setEmailFilter] = useState("ALL");
  const [sendingSubId, setSendingSubId] = useState(null);
  const [retryingLogId, setRetryingLogId] = useState(null);
  const [recOpen, setRecOpen] = useState(false);
  const [editRecTarget, setEditRecTarget] = useState(null);
  const [deleteRecTarget, setDeleteRecTarget] = useState(null);
  const [deletingRec, setDeletingRec] = useState(false);
  const [role, setRole] = useState("OWNER");
  const [receiverName, setReceiverName] = useState("");
  const [upiId, setUpiId] = useState("");
  const [qrFile, setQrFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [renewConfirmOpen, setRenewConfirmOpen] = useState(false);
  const [recErrors, setRecErrors] = useState({});
  const [initialQuery, setInitialQuery] = useState("");
  const [activeTab, setActiveTab] = useState("tenants");
  const [pendingClaimsCount, setPendingClaimsCount] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q") || "";
    const tab = params.get("tab") || "";
    if (q) setInitialQuery(q);
    if (["tenants", "claims", "cycles", "upi", "emails"].includes(tab)) {
      setActiveTab(tab);
    }
  }, []);

  const loadPendingClaimsCount = useCallback(async () => {
    try {
      const res = await apiFetch("/api/claims?status=PENDING");
      setPendingClaimsCount((res.claims || []).length);
    } catch {
      // non-fatal badge count
    }
  }, []);

  const loadReceivers = useCallback(async () => {
    try {
      const res = await apiFetch("/api/receivers");
      setReceivers(res.receivers || []);
    } catch (err) {
      showToast(err.message, "error");
    }
  }, [showToast]);

  const loadSubscriptions = useCallback(async () => {
    try {
      const res = await apiFetch("/api/subscriptions");
      setSubscriptions(res.subscriptions || []);
    } catch (err) {
      showToast(err.message, "error");
    }
  }, [showToast]);

  const loadEmailLogs = useCallback(
    async (statusVal = emailFilter) => {
      try {
        const res = await apiFetch(`/api/emails/outbox?status=${statusVal}`);
        setEmailLogs(res.logs || []);
        setEmailSummary(res.summary || { total: 0, SENT: 0, PENDING: 0, FAILED: 0, DEAD: 0 });
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    [emailFilter, showToast]
  );

  useEffect(() => {
    loadReceivers();
    loadSubscriptions();
    loadPendingClaimsCount();
  }, [loadReceivers, loadSubscriptions, loadPendingClaimsCount]);

  useEffect(() => {
    loadEmailLogs(emailFilter);
  }, [emailFilter, loadEmailLogs]);

  const openAddReceiver = () => {
    setEditRecTarget(null);
    setRole("OWNER");
    setReceiverName("");
    setUpiId("");
    setQrFile(null);
    setRecErrors({});
    setRecOpen(true);
  };

  const openEditReceiver = (rec) => {
    setEditRecTarget(rec);
    setRole(rec.role);
    setReceiverName(rec.receiverName || "");
    setUpiId(rec.upiId || "");
    setQrFile(null);
    setRecErrors({});
    setRecOpen(true);
  };

  const handleSaveReceiver = async (e) => {
    e.preventDefault();
    const check = validateSchema(upiReceiverSchema, {
      receiverName: receiverName.trim(),
      upiId: upiId.trim(),
    });
    if (!check.valid) {
      setRecErrors(check.errors);
      showToast(Object.values(check.errors)[0], "error");
      return;
    }
    setRecErrors({});
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("role", role);
      fd.append("receiverName", receiverName.trim());
      fd.append("upiId", upiId.trim());
      fd.append("isActive", editRecTarget ? String(Boolean(editRecTarget.isActive)) : "true");
      if (qrFile) fd.append("qrImage", qrFile);

      if (editRecTarget?._id) {
        await apiFetch(`/api/receivers/${editRecTarget._id}`, { method: "PATCH", body: fd });
        showToast(`${role} UPI receiver updated`);
      } else {
        await apiFetch("/api/receivers", { method: "POST", body: fd });
        showToast(`${role} UPI receiver saved`);
      }
      setRecOpen(false);
      setEditRecTarget(null);
      setReceiverName("");
      setUpiId("");
      setQrFile(null);
      await loadReceivers();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReceiver = async () => {
    if (!deleteRecTarget?._id) return;
    setDeletingRec(true);
    try {
      await apiFetch(`/api/receivers/${deleteRecTarget._id}`, { method: "DELETE" });
      showToast(`Deleted receiver "${deleteRecTarget.upiId}"`);
      setDeleteRecTarget(null);
      await loadReceivers();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setDeletingRec(false);
    }
  };

  const handleToggleReceiver = async (rec) => {
    try {
      await apiFetch(`/api/receivers/${rec._id}`, {
        method: "PATCH",
        body: { isActive: !rec.isActive },
      });
      showToast("Receiver status updated");
      await loadReceivers();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleGenerateRenewals = async () => {
    setRenewing(true);
    try {
      const res = await apiFetch("/api/subscriptions", { method: "POST" });
      showToast(`Generated ${res.createdCount} new billing cycles`);
      setRenewConfirmOpen(false);
      await loadSubscriptions();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setRenewing(false);
    }
  };

  const handleSendRentEmail = async (sub) => {
    setSendingSubId(sub._id);
    try {
      const res = await apiFetch("/api/emails/send-rent", {
        method: "POST",
        body: { subscriptionId: sub._id },
      });
      showToast(`Rent email queued for ${res.to}`);
      await loadEmailLogs(emailFilter);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSendingSubId(null);
    }
  };

  const handleRetryEmail = async (logId) => {
    setRetryingLogId(logId);
    try {
      await apiFetch(`/api/emails/outbox/${logId}/retry`, { method: "POST" });
      showToast("Email re-queued for delivery");
      await loadEmailLogs(emailFilter);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setRetryingLogId(null);
    }
  };

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Billing, UPI Receivers & Verifications"
          description="Manage Owner & Warden UPI QRs, cycle renewals, and verify all claims."
          actions={
            <Toolbar aria-label="Billing controls" className="flex w-full gap-2 sm:w-auto">
              <Button variant="secondary" loading={renewing} onClick={() => setRenewConfirmOpen(true)} className="flex-1 text-xs sm:flex-initial sm:text-sm">
                <RefreshCw className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                Renewals
              </Button>
              <Button onClick={openAddReceiver} className="flex-1 text-xs sm:flex-initial sm:text-sm">
                <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                Add UPI QR
              </Button>
            </Toolbar>
          }
        />

        {/* Mobile quick links to the other finance screens under Money */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5 lg:hidden">
          {[
            { href: "/owner/deposits", label: "Deposits", icon: PiggyBank },
            { href: "/owner/expenses", label: "Expenses & Cash", icon: Wallet },
            { href: "/owner/electricity", label: "Meter Readings", icon: Zap },
            { href: "/owner/reports", label: "Reports & Excel", icon: FileBarChart2 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-foreground shadow-xs transition hover:border-primary/40 hover:bg-primary-soft"
              >
                <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </div>

        {/* Compact Quick-Jump Summary Strip */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveTab("claims")}
            className={`tap-press flex items-center gap-2.5 rounded-2xl border bg-surface p-3 text-left shadow-card transition ${
              activeTab === "claims" ? "border-primary/50 ring-2 ring-primary/15" : "border-border"
            }`}
          >
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${pendingClaimsCount > 0 ? "bg-warning-soft text-warning" : "bg-success-soft text-success"}`}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="tabular-nums font-display text-base font-bold leading-tight text-foreground">
                {pendingClaimsCount}
              </p>
              <p className="truncate text-[11px] font-medium text-muted-foreground">Proofs</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("cycles")}
            className={`tap-press flex items-center gap-2.5 rounded-2xl border bg-surface p-3 text-left shadow-card transition ${
              activeTab === "cycles" ? "border-primary/50 ring-2 ring-primary/15" : "border-border"
            }`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="tabular-nums font-display text-base font-bold leading-tight text-foreground">
                {subscriptions.length}
              </p>
              <p className="truncate text-[11px] font-medium text-muted-foreground">Cycles</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("upi")}
            className={`tap-press flex items-center gap-2.5 rounded-2xl border bg-surface p-3 text-left shadow-card transition ${
              activeTab === "upi" ? "border-primary/50 ring-2 ring-primary/15" : "border-border"
            }`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info">
              <QrCode className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="tabular-nums font-display text-base font-bold leading-tight text-foreground">
                {receivers.filter((r) => r.active).length}
              </p>
              <p className="truncate text-[11px] font-medium text-muted-foreground">Active QRs</p>
            </div>
          </button>
        </div>

        <AppTabs
          value={activeTab}
          onValueChange={setActiveTab}
          tabs={[
            {
              value: "tenants",
              label: "Tenant Payments",
              content: <TenantPaymentMatrix role="OWNER" initialQuery={initialQuery} />,
            },
            {
              value: "claims",
              label: pendingClaimsCount > 0 ? `Payment Proofs (${pendingClaimsCount})` : "Payment Proofs",
              content: <ClaimsVerifier role="OWNER" />,
            },
            {
              value: "cycles",
              label: `Rent Cycles (${subscriptions.length})`,
              content: (
                <Card className="space-y-4">
                  {subscriptions.length === 0 ? (
                    <EmptyState
                      icon={Mail}
                      title="No rent cycles yet"
                      description="Onboard a tenant to generate their first rent cycle automatically."
                    />
                  ) : (
                    <>
                      <div className="hidden md:block">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Tenant</TableHead>
                              <TableHead>Period</TableHead>
                              <TableHead>Due By</TableHead>
                              <TableHead>Due Amount</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead className="text-right">Email</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {subscriptions.map((sub) => {
                              const tenant = sub.tenantId || {};
                              const outstanding = Math.max(
                                0,
                                Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0)
                              );
                              return (
                                <TableRow key={sub._id}>
                                  <TableCell>
                                    <p className="font-semibold text-foreground">
                                      {tenant.name || "Tenant"}
                                    </p>
                                    <p className="tabular-nums text-[11px] text-muted-foreground">
                                      {sub.buildingName ? `${sub.buildingName} · ` : ""}Room{" "}
                                      {sub.roomNumber} Bed {sub.bedNumber}
                                    </p>
                                    {!tenant.email && (
                                      <Badge
                                        variant="secondary"
                                        className="mt-1 bg-warning-soft text-[10px] text-warning"
                                      >
                                        No email saved
                                      </Badge>
                                    )}
                                  </TableCell>
                                  <TableCell className="tabular-nums text-xs text-muted-foreground">
                                    {formatDateDDMMMYYYY(sub.cycleStart)} –{" "}
                                    {formatDateDDMMMYYYY(sub.cycleEnd)}
                                  </TableCell>
                                  <TableCell className="tabular-nums text-xs text-foreground">
                                    {formatDateDDMMMYYYY(sub.dueDate)}
                                  </TableCell>
                                  <TableCell className="tabular-nums font-semibold text-foreground">
                                    {formatINR(outstanding)}
                                  </TableCell>
                                  <TableCell>
                                    <StatusPill
                                  status={
                                    sub.status === "CLOSED" || outstanding <= 0
                                      ? "PAID"
                                      : sub.paidAmount > 0
                                        ? "PARTIAL"
                                        : sub.status === "OVERDUE"
                                          ? "OVERDUE"
                                          : "DUE"
                                  }
                                />
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <Button
                                      variant="secondary"
                                      disabled={!tenant.email || sub.status === "CLOSED"}
                                      loading={sendingSubId === sub._id}
                                      onClick={() => handleSendRentEmail(sub)}
                                      className="min-h-[34px] px-3 text-xs"
                                    >
                                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                      Send Email Now
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                      <div className="grid gap-3 md:hidden">
                        {subscriptions.map((sub) => {
                          const tenant = sub.tenantId || {};
                          const outstanding = Math.max(
                            0,
                            Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0)
                          );
                          return (
                            <div
                              key={sub._id}
                              className="space-y-2.5 rounded-2xl border border-border bg-surface p-4 text-xs shadow-card"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="font-display text-sm font-bold text-foreground">
                                    {tenant.name || "Tenant"}
                                  </p>
                                  <p className="tabular-nums text-muted-foreground">
                                    {sub.buildingName ? `${sub.buildingName} · ` : ""}Room{" "}
                                    {sub.roomNumber} Bed {sub.bedNumber}
                                  </p>
                                </div>
                                <StatusPill
                                  status={
                                    sub.status === "CLOSED" || outstanding <= 0
                                      ? "PAID"
                                      : sub.paidAmount > 0
                                        ? "PARTIAL"
                                        : sub.status === "OVERDUE"
                                          ? "OVERDUE"
                                          : "DUE"
                                  }
                                />
                              </div>
                              <p className="tabular-nums inline-flex items-center gap-1.5 text-muted-foreground">
                                <CalendarClock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                <span>
                                  {formatDateDDMMMYYYY(sub.cycleStart)} –{" "}
                                  {formatDateDDMMMYYYY(sub.cycleEnd)} · Due{" "}
                                  <strong className="text-foreground">{formatDateDDMMMYYYY(sub.dueDate)}</strong>
                                </span>
                              </p>
                              <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                                <span className="tabular-nums font-bold text-foreground">
                                  Due: {formatINR(outstanding)}
                                </span>
                                {tenant.email ? (
                                  <Button
                                    variant="secondary"
                                    disabled={sub.status === "CLOSED"}
                                    loading={sendingSubId === sub._id}
                                    onClick={() => handleSendRentEmail(sub)}
                                    className="min-h-[36px] px-3 text-xs"
                                  >
                                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                    Send Email
                                  </Button>
                                ) : (
                                  <Badge
                                    variant="secondary"
                                    className="bg-warning-soft text-[10px] text-warning"
                                  >
                                    No email saved
                                  </Badge>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </Card>
              ),
            },
            {
              value: "emails",
              label: `Email Log (${emailSummary.total})`,
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Card className="space-y-0.5">
                      <p className="text-[11px] font-medium text-muted-foreground">Sent</p>
                      <p className="tabular-nums font-display text-xl font-bold text-success">
                        {emailSummary.SENT}
                      </p>
                    </Card>
                    <Card className="space-y-0.5">
                      <p className="text-[11px] font-medium text-muted-foreground">Pending</p>
                      <p className="tabular-nums font-display text-xl font-bold text-foreground">
                        {emailSummary.PENDING}
                      </p>
                    </Card>
                    <Card className="space-y-0.5">
                      <p className="text-[11px] font-medium text-muted-foreground">Retrying</p>
                      <p className="tabular-nums font-display text-xl font-bold text-warning">
                        {emailSummary.FAILED}
                      </p>
                    </Card>
                    <Card className="space-y-0.5">
                      <p className="text-[11px] font-medium text-muted-foreground">Dead / Stopped</p>
                      <p className="tabular-nums font-display text-xl font-bold text-danger">
                        {emailSummary.DEAD}
                      </p>
                    </Card>
                  </div>

                  <Card className="space-y-4">
                    <div className="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <AppSegmentedControl
                        ariaLabel="Filter email delivery status"
                        value={emailFilter}
                        onValueChange={(v) => setEmailFilter(v || "ALL")}
                        options={[
                          { value: "ALL", label: "All" },
                          { value: "SENT", label: "Sent" },
                          { value: "PENDING", label: "Pending" },
                          { value: "FAILED", label: "Failed" },
                          { value: "DEAD", label: "Dead" },
                        ]}
                      />
                      <Button
                        variant="secondary"
                        onClick={() => loadEmailLogs(emailFilter)}
                        className="min-h-[36px] px-3 text-xs"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Refresh
                      </Button>
                    </div>

                    {emailLogs.length === 0 ? (
                      <EmptyState
                        icon={Mail}
                        title="No emails in this log"
                        description="Automated rent bills, reminders, and receipts will appear here as they are queued and sent."
                      />
                    ) : (
                      <div className="divide-y divide-border">
                        {emailLogs.map((log) => (
                          <div
                            key={log._id}
                            className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-foreground">
                                  {log.recipientName || log.recipientEmail}
                                </span>
                                <Badge variant="secondary" className="text-[10px]">
                                  {log.template}
                                </Badge>
                                <StatusPill
                                  status={
                                    log.status === "SENT"
                                      ? "VERIFIED"
                                      : log.status === "PENDING"
                                        ? "PENDING"
                                        : "REJECTED"
                                  }
                                  label={log.status}
                                />
                              </div>
                              <p className="truncate text-muted-foreground">
                                {log.recipientEmail} · {log.subject}
                              </p>
                              <p className="tabular-nums text-[11px] text-muted-foreground">
                                {log.sentAt
                                  ? `Sent ${formatDateTimeIST(log.sentAt)}`
                                  : `Queued ${formatDateTimeIST(log.createdAt)}`}
                              </p>
                              {log.lastError && (
                                <p className="text-[11px] text-danger">Error: {log.lastError}</p>
                              )}
                            </div>
                            {["FAILED", "DEAD"].includes(log.status) && (
                              <Button
                                variant="secondary"
                                loading={retryingLogId === log._id}
                                onClick={() => handleRetryEmail(log._id)}
                                className="min-h-[34px] px-3 text-xs"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                Retry
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </div>
              ),
            },
            {
              value: "receivers",
              label: `UPI Receivers (${receivers.length})`,
              content: (
                <div className="grid gap-3 sm:grid-cols-2">
                  {receivers.map((r) => (
                    <Card key={r._id} className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {r.qrImageUrl ? (
                            <img
                              src={r.qrImageUrl}
                              alt={`${r.role} QR`}
                              className="h-14 w-14 rounded-xl border border-border object-contain p-0.5"
                            />
                          ) : (
                            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-background/70 text-muted-foreground">
                              <QrCode className="h-6 w-6" aria-hidden="true" />
                            </div>
                          )}
                          <div>
                            <p className="text-sm font-bold text-foreground">
                              {r.receiverName} ({r.role})
                            </p>
                            <p className="tabular-nums text-xs text-muted-foreground">{r.upiId}</p>
                          </div>
                        </div>
                        <StatusPill
                          status={r.isActive ? "ACTIVE" : "INACTIVE"}
                          label={r.isActive ? "ACTIVE" : "DISABLED"}
                        />
                      </div>
                      <SwitchField
                        label="Active for Tenant Payments"
                        checked={Boolean(r.isActive)}
                        onCheckedChange={() => handleToggleReceiver(r)}
                      />
                      <div className="flex gap-2 border-t border-border pt-2.5">
                        <Button
                          variant="secondary"
                          className="min-h-[38px] flex-1 text-xs"
                          onClick={() => openEditReceiver(r)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit UPI / QR
                        </Button>
                        <Button
                          variant="danger"
                          className="min-h-[38px] flex-1 text-xs"
                          onClick={() => setDeleteRecTarget(r)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              ),
            },
          ]}
        />
      </div>

      <BottomSheet
        open={recOpen}
        onClose={() => {
          setRecOpen(false);
          setEditRecTarget(null);
        }}
        title={editRecTarget ? `Edit ${editRecTarget.role} UPI Receiver` : "Configure UPI Receiver"}
        subtitle={
          editRecTarget
            ? "Leave QR blank to keep the existing image."
            : "Active receivers automatically power tenant QR & GPay/PhonePe/Paytm buttons."
        }
      >
        <form onSubmit={handleSaveReceiver} className="space-y-3.5">
          <RadioGroupField
            label="Receiver Role"
            name="receiverRole"
            value={role}
            onValueChange={setRole}
            options={[
              { value: "OWNER", label: "OWNER QR" },
              { value: "WARDEN", label: "WARDEN QR" },
            ]}
          />
          <InputField
            id="rec-name"
            name="receiverName"
            label="Account Holder / PG Name"
            placeholder="e.g., Sunrise PG Residency"
            value={receiverName}
            error={recErrors.receiverName}
            onValueChange={(v) => {
              setRecErrors((prev) => ({ ...prev, receiverName: undefined }));
              setReceiverName(v);
            }}
            required
          />
          <InputField
            id="rec-upi"
            name="upiId"
            label="UPI ID"
            placeholder="e.g., wardenpg@okicici"
            value={upiId}
            error={recErrors.upiId}
            onValueChange={(v) => {
              setRecErrors((prev) => ({ ...prev, upiId: undefined }));
              setUpiId(v);
            }}
            required
          />
          <FileInputField
            id="rec-qr"
            name="qrImage"
            label={editRecTarget ? "Replace UPI QR Image (optional)" : "UPI QR Image (optional)"}
            accept="image/*"
            onFileChange={setQrFile}
          />
          <Button type="submit" loading={saving} className="w-full">
            {editRecTarget ? "Save Changes" : "Save Active Receiver"}
          </Button>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleteRecTarget)}
        onClose={() => setDeleteRecTarget(null)}
        onConfirm={handleDeleteReceiver}
        loading={deletingRec}
        variant="danger"
        confirmLabel="Delete Receiver"
        title={deleteRecTarget ? `Delete "${deleteRecTarget.upiId}"?` : "Delete Receiver"}
        message="This permanently removes the receiver and its QR image. If past payment claims reference it, deletion will be blocked — disable it instead to preserve payment history."
      />

      <ConfirmDialog
        open={renewConfirmOpen}
        onClose={() => setRenewConfirmOpen(false)}
        onConfirm={handleGenerateRenewals}
        loading={renewing}
        variant="primary"
        confirmLabel="Generate Cycles"
        title="Run Cycle Renewals Now?"
        message="This generates new rent billing cycles for all active tenants whose current cycle has ended. Already-generated cycles are safely skipped."
      />
    </>
  );
}
