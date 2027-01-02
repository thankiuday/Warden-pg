"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  HelpCircle,
  Maximize2,
  QrCode,
  Receipt,
  Upload,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/keyframery/alert";
import { useAppShell } from "@/components/layout/AppShell.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { TenantAcBillsSection } from "@/components/features/TenantAcBillsSection.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAccordion,
  BottomSheet,
  Button,
  EmptyState,
  ErrorState,
  FileInputField,
  InputField,
  NumberField,
  RadioGroupField,
  SelectField,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  CopyChipButton,
  GroupedList,
  HorizontalChipRail,
  MediaPreviewSheet,
  PassbookRow,
  PassbookSkeleton,
  PullToRefresh,
  SheetFooterBar,
  StickyBottomBar,
  triggerHaptic,
} from "@/components/ui/mobile";
import { createClaimSchema, validateSchema } from "@/lib/clientValidation.js";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

const LOAD_STEP = 8;
const PENDING_UPI_STORAGE_KEY = "warden_pending_upi_intent";

function buildUpiLinks({ upiId, receiverName, amountRupees, note }) {
  const safeUpi = String(upiId || "").trim();
  if (!safeUpi) return null;
  const params = new URLSearchParams();
  params.set("pa", safeUpi);
  params.set("pn", String(receiverName || "Warden PG").trim());
  if (Number(amountRupees) > 0) params.set("am", Number(amountRupees).toFixed(2));
  params.set("cu", "INR");
  if (note) params.set("tn", String(note).slice(0, 60));
  const qs = params.toString();
  return {
    gpay: `tez://upi/pay?${qs}`,
    phonepe: `phonepe://pay?${qs}`,
    paytm: `paytmmp://pay?${qs}`,
    any: `upi://pay?${qs}`,
  };
}

export default function TenantPaymentsPage() {
  const { showToast, isOnline } = useToast();
  const { setHeaderActions } = useAppShell();

  const [subscriptions, setSubscriptions] = useState([]);
  const [receivers, setReceivers] = useState([]);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [activeTab, setActiveTab] = useState("qr");
  const [acUnpaidCount, setAcUnpaidCount] = useState(0);
  const [selectedReceiverIdx, setSelectedReceiverIdx] = useState(0);
  const [visibleClaims, setVisibleClaims] = useState(LOAD_STEP);

  const [helpOpen, setHelpOpen] = useState(false);
  const [previewMedia, setPreviewMedia] = useState(null);
  const [showUtrField, setShowUtrField] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedSubId, setSelectedSubId] = useState("");
  const [paidTo, setPaidTo] = useState("OWNER");
  const [amountRupees, setAmountRupees] = useState("");
  const [utrNumber, setUtrNumber] = useState("");
  const [screenshot, setScreenshot] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [claimErrors, setClaimErrors] = useState({});
  const [returnedFromUpi, setReturnedFromUpi] = useState(false);

  // Pin crisp "?" and Statement icon buttons right into AppShell mobile header
  useEffect(() => {
    setHeaderActions(
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          aria-label="How payment verification works"
          className="tap-press flex h-10 w-10 items-center justify-center rounded-xl text-foreground hover:bg-muted"
        >
          <HelpCircle className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
        <Link
          href="/tenant/statement"
          aria-label="Open statement"
          className="tap-press flex h-10 w-10 items-center justify-center rounded-xl text-foreground hover:bg-muted"
        >
          <Receipt className="h-4.5 w-4.5" aria-hidden="true" />
        </Link>
      </div>
    );
    return () => setHeaderActions(null);
  }, [setHeaderActions]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [subRes, recRes, claimRes, acRes] = await Promise.all([
        apiFetch("/api/subscriptions"),
        apiFetch("/api/receivers"),
        apiFetch("/api/claims"),
        apiFetch("/api/ac-bills").catch(() => ({ unpaidCount: 0 })),
      ]);
      const subs = subRes.subscriptions || [];
      setSubscriptions(subs);
      setReceivers(recRes.receivers || []);
      setClaims(claimRes.claims || []);
      setAcUnpaidCount(Number(acRes?.unpaidCount || 0));
      setVisibleClaims(LOAD_STEP);

      const firstDue = subs.find((s) => s.status !== "CLOSED") || subs[0];
      if (firstDue) {
        setSelectedSubId(firstDue._id);
        const out = Math.max(0, Number(firstDue.totalAmount || 0) - Number(firstDue.paidAmount || 0));
        setAmountRupees(out > 0 ? String(out / 100) : "");
      }
    } catch (err) {
      setLoadError(err.message || "Could not load payment details.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("upload") === "1") setSheetOpen(true);
    const tab = params.get("tab");
    if (tab && ["qr", "ac-bills", "cycles", "claims"].includes(tab)) {
      setActiveTab(tab);
    }
  }, []);

  // Detect return from GPay / PhonePe / Paytm
  useEffect(() => {
    const checkReturnFromUpi = () => {
      if (typeof window === "undefined") return;
      try {
        const raw = window.sessionStorage.getItem(PENDING_UPI_STORAGE_KEY);
        if (!raw) return;
        const intent = JSON.parse(raw);
        if (!intent?.startedAt || Date.now() - intent.startedAt > 30 * 60 * 1000) {
          window.sessionStorage.removeItem(PENDING_UPI_STORAGE_KEY);
          return;
        }
        window.sessionStorage.removeItem(PENDING_UPI_STORAGE_KEY);
        if (intent.subscriptionId) setSelectedSubId(intent.subscriptionId);
        if (intent.paidTo) setPaidTo(intent.paidTo);
        if (intent.amountRupees) setAmountRupees(String(intent.amountRupees));
        setReturnedFromUpi(true);
        setSheetOpen(true);
      } catch {
        // ignore
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") checkReturnFromUpi();
    };
    window.addEventListener("focus", checkReturnFromUpi);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", checkReturnFromUpi);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const totalDue = subscriptions.reduce(
    (s, sub) => s + Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0)),
    0
  );
  const openCycles = subscriptions.filter((s) => s.status !== "CLOSED");
  const openCycleIds = new Set(openCycles.map((s) => String(s._id)));
  const latestRejectedClaim = claims.find(
    (c) => c.status === "REJECTED" && openCycleIds.has(String(c.subscriptionId))
  );

  const openReuploadForClaim = (claim) => {
    if (claim?.subscriptionId) setSelectedSubId(String(claim.subscriptionId));
    if (claim?.paidTo) setPaidTo(claim.paidTo);
    if (claim?.amountPaid > 0) setAmountRupees(String(Number(claim.amountPaid) / 100));
    setUtrNumber("");
    setScreenshot(null);
    setClaimErrors({});
    setSheetOpen(true);
  };
  const activeReceiver = receivers.find((r) => r.role === paidTo) || receivers[0];
  const shownReceiver = receivers[selectedReceiverIdx] || receivers[0] || null;

  const handleLaunchUpiApp = (receiver, appKey) => {
    const targetSub = subscriptions.find((s) => s._id === selectedSubId) || openCycles[0];
    const targetOut = targetSub
      ? Math.max(0, Number(targetSub.totalAmount || 0) - Number(targetSub.paidAmount || 0))
      : 0;
    const amt =
      Number(amountRupees) > 0
        ? Number(amountRupees)
        : targetOut > 0
          ? targetOut / 100
          : 0;
    const links = buildUpiLinks({
      upiId: receiver.upiId,
      receiverName: receiver.receiverName,
      amountRupees: amt,
      note: targetSub ? `PG Rent ${targetSub.billingMonth}` : "PG Rent Payment",
    });
    if (!links) {
      showToast("UPI ID not configured for this receiver.", "error");
      return;
    }
    triggerHaptic(10);
    try {
      window.sessionStorage.setItem(
        PENDING_UPI_STORAGE_KEY,
        JSON.stringify({
          subscriptionId: targetSub?._id || "",
          paidTo: receiver.role,
          receiverId: receiver._id,
          amountRupees: amt > 0 ? String(amt) : "",
          startedAt: Date.now(),
        })
      );
    } catch {
      // ignore
    }
    setPaidTo(receiver.role);
    if (amt > 0) setAmountRupees(String(amt));
    window.location.href = links[appKey] || links.any;
  };

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    if (!isOnline) {
      showToast("Internet connection is required to submit payment proof.", "error");
      return;
    }
    if (!screenshot && !utrNumber.trim()) {
      setShowUtrField(true);
      setClaimErrors({ utrNumber: "Upload your payment screenshot or enter the 12-digit UTR." });
      showToast("Please upload your payment screenshot (or enter the 12-digit UTR).", "error");
      return;
    }
    const check = validateSchema(createClaimSchema, {
      subscriptionId: selectedSubId,
      amountRupees,
      paidTo,
      receiverId: activeReceiver?._id,
      utrNumber: utrNumber.trim(),
    });
    if (!check.valid) {
      setClaimErrors(check.errors);
      showToast(Object.values(check.errors)[0], "error");
      return;
    }
    setClaimErrors({});
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("subscriptionId", selectedSubId);
      fd.append("amountRupees", amountRupees);
      fd.append("paidTo", paidTo);
      if (activeReceiver?._id) fd.append("receiverId", activeReceiver._id);
      fd.append("utrNumber", utrNumber.trim());
      if (screenshot) fd.append("screenshot", screenshot);

      await apiFetch("/api/claims", { method: "POST", body: fd });
      showToast("Payment proof submitted! Status updates after verification.");
      setSheetOpen(false);
      setReturnedFromUpi(false);
      setUtrNumber("");
      setScreenshot(null);
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const displayedClaims = claims.slice(0, visibleClaims);
  const remainingClaims = Math.max(0, claims.length - displayedClaims.length);

  return (
    <PullToRefresh onRefresh={loadData}>
      <div className="space-y-4 pb-16 lg:pb-0">
        <PageHeader
          title="Payments & UPI"
          description="Pay Owner or Warden UPI QR and upload your screenshot (or 12-digit UTR)."
          hideActionsOnMobile
          actions={
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setHelpOpen(true)}>
                <HelpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
                How it works
              </Button>
              <Link
                href="/tenant/statement"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:bg-muted"
              >
                <Receipt className="h-4 w-4" aria-hidden="true" />
                Statement
              </Link>
            </div>
          }
        />

        {loading ? (
          <PassbookSkeleton />
        ) : loadError ? (
          <ErrorState title="Could not load payments" message={loadError} onRetry={loadData} />
        ) : (
          <>
            {/* Compact Hero Due Strip */}
            <div className="flex items-center justify-between gap-3 rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 p-4 text-white shadow-elevated sm:p-5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                  {totalDue > 0 ? "Total Outstanding Due" : "All Dues Cleared"}
                </p>
                <p className="tabular-nums mt-0.5 font-display text-2xl font-bold sm:text-3xl">
                  {formatINR(totalDue)}
                </p>
              </div>
              <Button
                onClick={() => setSheetOpen(true)}
                disabled={openCycles.length === 0}
                className="hidden bg-white text-slate-900 hover:bg-primary-soft lg:inline-flex"
              >
                <Upload className="h-4 w-4 text-primary" aria-hidden="true" />
                Submit Proof
              </Button>
              {totalDue > 0 && (
                <span className="tabular-nums rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-indigo-100 lg:hidden">
                  {openCycles.length} cycle{openCycles.length > 1 ? "s" : ""}
                </span>
              )}
            </div>

            {latestRejectedClaim && (
              <div className="flex flex-col gap-2.5 rounded-2xl border border-danger/30 bg-danger-soft p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-display text-xs font-bold text-danger sm:text-sm">
                    Payment Proof Rejected ({formatINR(latestRejectedClaim.amountPaid)} · {latestRejectedClaim.billingMonth})
                  </p>
                  <p className="mt-0.5 text-xs text-danger/90">
                    Reason: {latestRejectedClaim.rejectionReason || "Please verify your UTR/screenshot and upload again."}
                  </p>
                </div>
                <Button
                  variant="danger"
                  onClick={() => openReuploadForClaim(latestRejectedClaim)}
                  className="shrink-0"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Re-upload Proof
                </Button>
              </div>
            )}

            {/* Crisp Sticky Tabs */}
            <HorizontalChipRail
              sticky
              ariaLabel="Payment sections"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: "qr", label: "Pay UPI" },
                { value: "ac-bills", label: "AC Bills", count: acUnpaidCount || undefined },
                { value: "cycles", label: "Cycles", count: subscriptions.length },
                { value: "claims", label: "Proofs", count: claims.length },
              ]}
            />

            {activeTab === "ac-bills" && (
              <TenantAcBillsSection onUnpaidCountChange={setAcUnpaidCount} />
            )}

            {activeTab === "qr" && (
              <div className="space-y-4">
                {receivers.length === 0 ? (
                  <EmptyState
                    icon={QrCode}
                    title="No active UPI receivers configured"
                    description="Contact Owner or Warden for payment details."
                  />
                ) : (
                  <>
                    {/* Owner / Warden Switcher when multiple receivers exist */}
                    {receivers.length > 1 && (
                      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border/70 bg-muted/70 p-1">
                        {receivers.map((r, idx) => {
                          const active = idx === selectedReceiverIdx;
                          return (
                            <button
                              key={r._id}
                              type="button"
                              onClick={() => {
                                setSelectedReceiverIdx(idx);
                                setPaidTo(r.role);
                              }}
                              className={`tap-press min-h-[40px] rounded-xl text-xs font-bold transition ${
                                active
                                  ? "bg-surface text-foreground shadow-sm ring-1 ring-border/70"
                                  : "text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {r.role} QR
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Prominent Scannable Receiver Card (PhonePe / GPay style) */}
                    {shownReceiver && (
                      <div className="mx-auto max-w-md rounded-3xl border border-border/80 bg-surface p-5 text-center shadow-card">
                        <StatusPill status="ACTIVE" label={`${shownReceiver.role} UPI QR`} />
                        <h3 className="mt-2 font-display text-lg font-bold text-foreground">
                          {shownReceiver.receiverName}
                        </h3>

                        {shownReceiver.qrImageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewMedia({
                                src: shownReceiver.qrImageUrl,
                                title: `${shownReceiver.receiverName} (${shownReceiver.role} QR)`,
                                subtitle: shownReceiver.upiId,
                              })
                            }
                            className="tap-press group relative mx-auto mt-4 flex h-52 w-52 items-center justify-center overflow-hidden rounded-3xl border border-border bg-white p-3 shadow-sm"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={shownReceiver.qrImageUrl}
                              alt={`${shownReceiver.role} UPI QR`}
                              className="h-full w-full object-contain"
                            />
                            <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/75 text-white">
                              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          </button>
                        )}

                        <div className="mt-3 flex items-center justify-center gap-2">
                          <CopyChipButton
                            text={shownReceiver.upiId}
                            label={shownReceiver.upiId}
                            copiedLabel="UPI ID Copied"
                            onCopied={() => showToast("UPI ID copied")}
                            className="tabular-nums max-w-full rounded-full px-4"
                          />
                        </div>

                        {/* 4-across UPI Quick App Launch Dock */}
                        {totalDue > 0 && shownReceiver.upiId && (
                          <div className="mt-5 space-y-2.5 border-t border-border/70 pt-4">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                              Pay {formatINR(totalDue)} with
                            </p>
                            <div className="grid grid-cols-4 gap-2">
                              {[
                                { key: "gpay", label: "GPay", bg: "bg-blue-50 text-blue-700" },
                                { key: "phonepe", label: "PhonePe", bg: "bg-violet-50 text-violet-700" },
                                { key: "paytm", label: "Paytm", bg: "bg-sky-50 text-sky-700" },
                                { key: "any", label: "Other", bg: "bg-muted text-foreground" },
                              ].map((app) => (
                                <button
                                  key={app.key}
                                  type="button"
                                  onClick={() => handleLaunchUpiApp(shownReceiver, app.key)}
                                  className="tap-press flex flex-col items-center gap-1.5"
                                >
                                  <span
                                    className={`flex h-12 w-12 items-center justify-center rounded-2xl text-xs font-extrabold ring-1 ring-black/5 ${app.bg}`}
                                  >
                                    {app.label.slice(0, 2).toUpperCase()}
                                  </span>
                                  <span className="text-[11px] font-semibold text-foreground">
                                    {app.label}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <Button
                          onClick={() => {
                            setPaidTo(shownReceiver.role);
                            setSheetOpen(true);
                          }}
                          disabled={openCycles.length === 0}
                          className="mt-5 hidden w-full lg:inline-flex"
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          I Paid {shownReceiver.role} — Upload Proof
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {activeTab === "cycles" && (
              <div className="space-y-3">
                {subscriptions.length === 0 ? (
                  <EmptyState
                    icon={Receipt}
                    title="No billing cycles yet"
                    description="Your monthly rent and electricity billing cycles will appear here."
                  />
                ) : (
                  <AppAccordion
                    multiple
                    defaultValue={openCycles[0]?._id ? [openCycles[0]._id] : []}
                    items={subscriptions.map((sub) => {
                      const rem = Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0));
                      return {
                        value: sub._id,
                        title: (
                          <div className="flex flex-wrap items-center gap-2 pr-2">
                            <span className="tabular-nums font-bold">{sub.billingMonth}</span>
                            <span className="tabular-nums text-xs font-semibold text-muted-foreground">
                              Due {formatINR(rem)}
                            </span>
                            <StatusPill status={sub.status} className="h-5 px-2 text-[10px]" />
                          </div>
                        ),
                        content: (
                          <div className="space-y-2.5">
                            <p className="tabular-nums text-xs text-muted-foreground">
                              {formatDateDDMMMYYYY(sub.cycleStart)} – {formatDateDDMMMYYYY(sub.cycleEnd)} · Due{" "}
                              {formatDateDDMMMYYYY(sub.dueDate)}
                            </p>
                            <div className="grid grid-cols-2 gap-2 rounded-xl bg-background p-3 sm:grid-cols-4">
                              <div>
                                <span className="text-muted-foreground">Base Rent</span>
                                <p className="tabular-nums font-semibold text-foreground">{formatINR(sub.baseRent)}</p>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Electricity</span>
                                <p className="tabular-nums font-semibold text-foreground">{formatINR(sub.electricityShare)}</p>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Paid</span>
                                <p className="tabular-nums font-semibold text-success">{formatINR(sub.paidAmount)}</p>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Balance</span>
                                <p className="tabular-nums font-bold text-foreground">{formatINR(rem)}</p>
                              </div>
                            </div>
                            {sub.proRataBreakdown && (
                              <p className="text-[11px] text-muted-foreground">{sub.proRataBreakdown}</p>
                            )}
                          </div>
                        ),
                      };
                    })}
                  />
                )}
              </div>
            )}

            {activeTab === "claims" && (
              <div className="space-y-3">
                {claims.length === 0 ? (
                  <EmptyState
                    icon={Receipt}
                    title="No payment proofs yet"
                    description="After paying via UPI, upload your screenshot or 12-digit UTR."
                  />
                ) : (
                  <>
                    <GroupedList>
                      {displayedClaims.map((c) => (
                        <div key={c._id} className="space-y-2 p-3.5 sm:p-4">
                          <PassbookRow
                            direction="in"
                            className="min-h-0 p-0 sm:p-0"
                            title={`${c.paidTo} QR · ${c.billingMonth}`}
                            subtitle={
                              c.utrNumber
                                ? `UTR ${c.utrNumber} · ${formatDateDDMMMYYYY(c.createdAt)}`
                                : `Screenshot proof · ${formatDateDDMMMYYYY(c.createdAt)}`
                            }
                            amountText={formatINR(c.amountPaid)}
                            status={c.status}
                          />
                          {c.rejectionReason && (
                            <p className="rounded-xl bg-danger-soft px-3 py-1.5 text-xs text-danger">
                              {c.rejectionReason}
                            </p>
                          )}
                          {(c.proofUrl || c.status === "APPROVED" || (c.status === "REJECTED" && openCycleIds.has(String(c.subscriptionId)))) && (
                            <div className="flex flex-wrap items-center gap-2 pl-[52px]">
                              {c.status === "REJECTED" && openCycleIds.has(String(c.subscriptionId)) && (
                                <button
                                  type="button"
                                  onClick={() => openReuploadForClaim(c)}
                                  className="tap-press inline-flex min-h-[34px] items-center gap-1 rounded-full bg-danger-soft px-3 text-[11px] font-bold text-danger"
                                >
                                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                                  Re-upload Proof
                                </button>
                              )}
                              {c.status === "APPROVED" && (
                                <a
                                  href={`/api/claims/${c._id}/receipt`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="tap-press inline-flex min-h-[34px] items-center gap-1 rounded-full bg-success-soft px-3 text-[11px] font-bold text-success"
                                >
                                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                                  Receipt
                                </a>
                              )}
                              {c.proofUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewMedia({
                                      src: c.proofUrl,
                                      title: `Payment Proof · ${formatINR(c.amountPaid)}`,
                                      subtitle: `${c.paidTo} QR · ${c.billingMonth}`,
                                    })
                                  }
                                  className="tap-press inline-flex min-h-[34px] items-center gap-1 rounded-full bg-primary-soft px-3 text-[11px] font-bold text-primary"
                                >
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                  Screenshot
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </GroupedList>

                    {remainingClaims > 0 && (
                      <button
                        type="button"
                        onClick={() => setVisibleClaims((n) => n + LOAD_STEP)}
                        className="tap-press flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-border bg-surface text-xs font-bold text-foreground shadow-card hover:bg-muted"
                      >
                        Show more ({remainingClaims} remaining)
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Sticky Thumb-Zone CTA Bar on Mobile */}
      {!loading && openCycles.length > 0 && (
        <StickyBottomBar>
          <Button
            onClick={() => setSheetOpen(true)}
            className="h-12 w-full rounded-2xl text-sm font-bold shadow-sm"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {returnedFromUpi ? "Attach Screenshot Now" : "I Paid — Upload Proof"}
          </Button>
        </StickyBottomBar>
      )}

      {/* How Verification Works Info Sheet */}
      <BottomSheet
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="How UPI Verification Works"
      >
        <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
          <p>
            1. Choose <strong className="text-foreground">Owner QR</strong> or{" "}
            <strong className="text-foreground">Warden QR</strong> and pay using GPay, PhonePe, Paytm, or any UPI app.
          </p>
          <p>
            2. Upload your payment screenshot (UTR is optional when screenshot is attached).
          </p>
          <p>
            3. Once staff verifies your payment, your rent balance updates automatically and a receipt is generated.
          </p>
          <SheetFooterBar>
            <Button onClick={() => setHelpOpen(false)} className="w-full">
              Got it
            </Button>
          </SheetFooterBar>
        </div>
      </BottomSheet>

      {/* Upload Proof Sheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setReturnedFromUpi(false);
        }}
        title="Upload Payment Proof"
        subtitle="Screenshot is enough — rent updates once verified."
      >
        <form onSubmit={handleSubmitClaim} className="space-y-4">
          {returnedFromUpi && (
            <Alert>
              <AlertDescription className="text-xs">
                <strong>Welcome back!</strong> Attach your payment screenshot below and submit.
              </AlertDescription>
            </Alert>
          )}

          <FileInputField
            id="claim-file"
            name="screenshot"
            label="Payment Screenshot"
            helper="Tap to upload GPay / PhonePe / Paytm screenshot"
            accept="image/*"
            onFileChange={(file) => {
              setClaimErrors((prev) => ({ ...prev, utrNumber: undefined }));
              setScreenshot(file);
            }}
          />

          <SelectField
            id="claim-sub"
            name="subscriptionId"
            label="Billing Period"
            value={selectedSubId}
            onValueChange={setSelectedSubId}
            items={openCycles.map((s) => ({
              value: s._id,
              label: `${s.billingMonth} — Due ${formatINR(Math.max(0, s.totalAmount - s.paidAmount))}`,
            }))}
            required
          />

          <RadioGroupField
            label="Paid To"
            name="paidTo"
            value={paidTo}
            onValueChange={setPaidTo}
            options={[
              { value: "OWNER", label: "Owner QR", description: "Verified by Owner" },
              { value: "WARDEN", label: "Warden QR", description: "Verified by Warden or Owner" },
            ]}
          />

          <NumberField
            id="claim-amount"
            name="amountRupees"
            label="Amount Paid (INR)"
            placeholder="e.g. 7500"
            min={1}
            step={0.01}
            value={amountRupees}
            error={claimErrors.amountRupees}
            onChange={(e) => {
              setClaimErrors((prev) => ({ ...prev, amountRupees: undefined }));
              setAmountRupees(e.target.value);
            }}
            required
          />

          {!showUtrField && !utrNumber ? (
            <button
              type="button"
              onClick={() => setShowUtrField(true)}
              className="text-xs font-semibold text-primary hover:underline"
            >
              + Add 12-digit UTR number (optional)
            </button>
          ) : (
            <InputField
              id="claim-utr"
              name="utrNumber"
              label="12-Digit UTR / UPI Ref No. (optional)"
              type="text"
              inputMode="numeric"
              maxLength={12}
              clearable
              placeholder="e.g., 435219876543"
              value={utrNumber}
              error={claimErrors.utrNumber}
              onValueChange={(v) => {
                setClaimErrors((prev) => ({ ...prev, utrNumber: undefined }));
                setUtrNumber(String(v).replace(/\D/g, "").slice(0, 12));
              }}
            />
          )}

          <SheetFooterBar>
            <Button type="submit" loading={submitting} className="w-full">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Submit Payment Proof
            </Button>
          </SheetFooterBar>
        </form>
      </BottomSheet>

      <MediaPreviewSheet
        open={Boolean(previewMedia)}
        onClose={() => setPreviewMedia(null)}
        src={previewMedia?.src}
        title={previewMedia?.title}
        subtitle={previewMedia?.subtitle}
      />
    </PullToRefresh>
  );
}
