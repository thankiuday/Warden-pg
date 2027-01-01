"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/keyframery/popover";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  HelpCircle,
  QrCode,
  Receipt,
  Smartphone,
  Upload,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/keyframery/alert";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAccordion,
  AppPagination,
  AppTabs,
  BottomSheet,
  Button,
  Card,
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
import { createClaimSchema, validateSchema } from "@/lib/clientValidation.js";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

const PAGE_SIZE = 6;
const PENDING_UPI_STORAGE_KEY = "warden_pending_upi_intent";

function buildUpiLinks({ upiId, receiverName, amountRupees, note }) {
  const safeUpi = String(upiId || "").trim();
  if (!safeUpi) return null;
  const params = new URLSearchParams();
  params.set("pa", safeUpi);
  params.set("pn", String(receiverName || "Warden PG").trim());
  if (Number(amountRupees) > 0) {
    params.set("am", Number(amountRupees).toFixed(2));
  }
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
  const [subscriptions, setSubscriptions] = useState([]);
  const [receivers, setReceivers] = useState([]);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [claimPage, setClaimPage] = useState(1);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedSubId, setSelectedSubId] = useState("");
  const [paidTo, setPaidTo] = useState("OWNER");
  const [amountRupees, setAmountRupees] = useState("");
  const [utrNumber, setUtrNumber] = useState("");
  const [screenshot, setScreenshot] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [claimErrors, setClaimErrors] = useState({});
  const [returnedFromUpi, setReturnedFromUpi] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [subRes, recRes, claimRes] = await Promise.all([
        apiFetch("/api/subscriptions"),
        apiFetch("/api/receivers"),
        apiFetch("/api/claims"),
      ]);
      const subs = subRes.subscriptions || [];
      setSubscriptions(subs);
      setReceivers(recRes.receivers || []);
      setClaims(claimRes.claims || []);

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

  // Support /tenant/payments?upload=1 deep link from Tenant Home quick action
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("upload") === "1") {
      setSheetOpen(true);
    }
  }, []);

  // Detect return from native GPay / PhonePe / Paytm app and auto-open pre-filled proof sheet
  useEffect(() => {
    const checkReturnFromUpi = () => {
      if (typeof window === "undefined") return;
      try {
        const raw = window.sessionStorage.getItem(PENDING_UPI_STORAGE_KEY);
        if (!raw) return;
        const intent = JSON.parse(raw);
        // Only trigger within 30 minutes of clicking Pay
        if (!intent?.startedAt || Date.now() - intent.startedAt > 30 * 60 * 1000) {
          window.sessionStorage.removeItem(PENDING_UPI_STORAGE_KEY);
          return;
        }
        window.sessionStorage.removeItem(PENDING_UPI_STORAGE_KEY);
        if (intent.subscriptionId) setSelectedSubId(intent.subscriptionId);
        if (intent.paidTo) setPaidTo(intent.paidTo);
        if (intent.amountRupees) setAmountRupees(String(intent.amountRupees));
        setReturnedFromUpi(true);
        showToast("Back from UPI app? Tap Submit Payment Proof to attach your screenshot.", "info");
      } catch {
        // Ignore storage errors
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
  }, [showToast]);

  const handleLaunchUpiApp = (receiver, appKey) => {
    const targetSub =
      subscriptions.find((s) => s._id === selectedSubId) || openCycles[0];
    const targetOut = targetSub
      ? Math.max(0, Number(targetSub.totalAmount || 0) - Number(targetSub.paidAmount || 0))
      : 0;
    const amt =
      Number(amountRupees) > 0
        ? Number(amountRupees)
        : targetOut > 0
          ? targetOut / 100
          : 0;
    const note = targetSub
      ? `PG Rent ${targetSub.billingMonth}`
      : "PG Rent Payment";
    const links = buildUpiLinks({
      upiId: receiver.upiId,
      receiverName: receiver.receiverName,
      amountRupees: amt,
      note,
    });
    if (!links) {
      showToast("UPI ID not configured for this receiver.", "error");
      return;
    }

    if (typeof window !== "undefined") {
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
        // Ignore storage errors
      }
      setPaidTo(receiver.role);
      if (amt > 0) setAmountRupees(String(amt));
      window.location.href = links[appKey] || links.any;
    }
  };

  const totalDue = subscriptions.reduce(
    (s, sub) => s + Math.max(0, Number(sub.totalAmount || 0) - Number(sub.paidAmount || 0)),
    0
  );

  const activeReceiver = receivers.find((r) => r.role === paidTo) || receivers[0];
  const openCycles = subscriptions.filter((s) => s.status !== "CLOSED");
  const claimPageCount = Math.max(1, Math.ceil(claims.length / PAGE_SIZE));
  const pagedClaims = claims.slice((claimPage - 1) * PAGE_SIZE, claimPage * PAGE_SIZE);

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    if (!isOnline) {
      showToast("Internet connection is required to submit payment proof.", "error");
      return;
    }
    if (!screenshot && !utrNumber.trim()) {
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

  const qrTabContent = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-bold text-foreground">
            Scan Owner or Warden UPI QR
          </h2>
          <p className="text-xs text-muted-foreground">
            Pay using GPay, PhonePe, Paytm, or any UPI app, then tap &ldquo;Submit Proof&rdquo;.
          </p>
        </div>
      </div>

      {receivers.length === 0 ? (
        <EmptyState
          icon={QrCode}
          title="No active UPI receivers configured"
          description="Contact Owner or Warden for payment details."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {receivers.map((r) => (
            <Card key={r._id} className="flex flex-col justify-between gap-4 p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1.5">
                  <StatusPill status="ACTIVE" label={`${r.role} QR`} />
                  <h3 className="truncate font-display text-base font-bold text-foreground">
                    {r.receiverName}
                  </h3>
                  <p className="tabular-nums break-all text-xs font-medium text-muted-foreground">
                    {r.upiId}
                  </p>
                </div>
                {r.qrImageUrl && (
                  <img
                    src={r.qrImageUrl}
                    alt={`${r.role} UPI QR`}
                    className="h-24 w-24 shrink-0 rounded-2xl border border-border bg-white object-contain p-1.5 shadow-sm"
                  />
                )}
              </div>
              <div className="space-y-2.5">
                {totalDue > 0 && r.upiId && (
                  <div className="space-y-1.5 rounded-xl border border-primary/15 bg-primary-soft/60 p-2.5">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                      <Smartphone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Pay {formatINR(totalDue)} directly in your UPI app
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {[
                        { key: "gpay", label: "GPay" },
                        { key: "phonepe", label: "PhonePe" },
                        { key: "paytm", label: "Paytm" },
                        { key: "any", label: "Any UPI" },
                      ].map((app) => (
                        <button
                          key={app.key}
                          type="button"
                          onClick={() => handleLaunchUpiApp(r, app.key)}
                          className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-primary/25 bg-white px-2 text-xs font-bold text-foreground shadow-sm transition hover:bg-primary-soft"
                        >
                          {app.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[10px] text-primary/80">
                      On desktop, scan the QR or copy UPI ID. After paying, come back here to upload your screenshot.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <Button
                    variant="secondary"
                    className="w-full text-xs"
                    onClick={async () => {
                      try {
                        if (!navigator.clipboard?.writeText) {
                          throw new Error("Clipboard unavailable");
                        }
                        await navigator.clipboard.writeText(r.upiId);
                        showToast("UPI ID copied");
                      } catch {
                        showToast(`Copy manually: ${r.upiId}`, "info");
                      }
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy UPI ID
                  </Button>
                  <Button
                    className="w-full text-xs"
                    onClick={() => {
                      setPaidTo(r.role);
                      setSheetOpen(true);
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    I Paid {r.role}
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );

  const cyclesTabContent = (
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
                  <span className="text-xs font-normal text-muted-foreground">
                    Due {formatINR(rem)}
                  </span>
                  <StatusPill status={sub.status} />
                </div>
              ),
              content: (
                <div className="space-y-2.5">
                  <p className="tabular-nums text-xs text-muted-foreground">
                    Cycle: {formatDateDDMMMYYYY(sub.cycleStart)} –{" "}
                    {formatDateDDMMMYYYY(sub.cycleEnd)} · Due {formatDateDDMMMYYYY(sub.dueDate)}
                  </p>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-background p-3 sm:grid-cols-4">
                    <div>
                      <span className="text-muted-foreground">Base Rent</span>
                      <p className="tabular-nums font-semibold text-foreground">
                        {formatINR(sub.baseRent)}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Electricity</span>
                      <p className="tabular-nums font-semibold text-foreground">
                        {formatINR(sub.electricityShare)}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Paid</span>
                      <p className="tabular-nums font-semibold text-success">
                        {formatINR(sub.paidAmount)}
                      </p>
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
  );

  const claimsTabContent = (
    <div className="space-y-3">
      {claims.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No payment claims submitted"
          description="After paying via UPI, tap Submit Payment Proof with your screenshot or 12-digit UTR."
        />
      ) : (
        <>
          {pagedClaims.map((c) => (
            <Card key={c._id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="tabular-nums text-base font-bold text-foreground">
                    {formatINR(c.amountPaid)}
                  </p>
                  <p className="tabular-nums text-xs text-muted-foreground">
                    {c.utrNumber ? `UTR: ${c.utrNumber}` : "Screenshot proof"} · Paid to {c.paidTo} · {c.billingMonth}
                  </p>
                </div>
                <StatusPill status={c.status} />
              </div>
              {c.rejectionReason && (
                <p className="mt-2 rounded-lg bg-danger-soft px-2.5 py-1.5 text-xs text-danger">
                  Reason: {c.rejectionReason}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {c.receiptNumber
                    ? `Receipt: ${c.receiptNumber}`
                    : formatDateDDMMMYYYY(c.createdAt)}
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  {c.status === "APPROVED" && (
                    <a
                      href={`/api/claims/${c._id}/receipt`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-success hover:underline sm:min-h-[36px]"
                    >
                      <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                      Receipt
                    </a>
                  )}
                  {c.proofUrl && (
                    <a
                      href={c.proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-primary hover:underline sm:min-h-[36px]"
                    >
                      View Screenshot <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </Card>
          ))}
          <AppPagination
            page={claimPage}
            pageCount={claimPageCount}
            onPageChange={setClaimPage}
            ariaLabel="Submitted proofs pagination"
          />
        </>
      )}
    </div>
  );

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Payments & UPI"
          description="Pay Owner or Warden UPI QR and upload your screenshot (or 12-digit UTR)."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Popover>
                <PopoverTrigger
                  aria-label="How payment verification works"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-foreground shadow-sm transition hover:bg-muted"
                >
                  <HelpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
                  How it works
                </PopoverTrigger>
                <PopoverContent sideOffset={8} className="w-72 p-4 text-xs">
                  <PopoverTitle className="font-display text-sm font-bold text-foreground">
                    How UPI Verification Works
                  </PopoverTitle>
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">
                    Scan either QR, pay via any UPI app, and upload your payment screenshot (UTR is optional if screenshot is attached).
                    Your dues update once the Owner or Warden verifies the UTR.
                  </p>
                  <PopoverClose className="mt-3">Got it</PopoverClose>
                </PopoverContent>
              </Popover>
              <Link
                href="/tenant/statement"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-foreground shadow-sm transition hover:bg-muted"
              >
                <Receipt className="h-4 w-4" aria-hidden="true" />
                Statement
              </Link>
            </div>
          }
        />

        {loading ? (
          <SkeletonCard lines={4} />
        ) : loadError ? (
          <ErrorState title="Could not load payments" message={loadError} onRetry={loadData} />
        ) : (
          <>
            <Card className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Total Outstanding Due
                </p>
                <p className="tabular-nums mt-1 font-display text-2xl font-bold text-foreground">
                  {formatINR(totalDue)}
                </p>
              </div>
              <Button
                onClick={() => setSheetOpen(true)}
                disabled={openCycles.length === 0}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Submit Payment Proof
              </Button>
            </Card>

            <AppTabs
              defaultValue="qr"
              tabs={[
                { value: "qr", label: "Pay via UPI QR", content: qrTabContent },
                { value: "cycles", label: `Billing Cycles (${subscriptions.length})`, content: cyclesTabContent },
                { value: "claims", label: `Submitted Proofs (${claims.length})`, content: claimsTabContent },
              ]}
            />
          </>
        )}
      </div>

      <BottomSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setReturnedFromUpi(false);
        }}
        title="Upload Screenshot & Mark Paid"
        subtitle="Screenshot is enough — UTR is optional. Rent updates after staff verifies."
      >
        <form onSubmit={handleSubmitClaim} className="space-y-4">
          {returnedFromUpi && (
            <Alert>
              <AlertDescription className="text-xs">
                <strong>Welcome back!</strong> Upload your GPay/PhonePe/Paytm payment screenshot below and tap{" "}
                <strong>I Have Paid — Submit Proof</strong>.
              </AlertDescription>
            </Alert>
          )}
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
            label="Paid To Receiver"
            name="paidTo"
            value={paidTo}
            onValueChange={setPaidTo}
            options={[
              { value: "OWNER", label: "Owner UPI QR", description: "Verified by Owner" },
              { value: "WARDEN", label: "Warden UPI QR", description: "Verified by Warden or Owner" },
            ]}
          />

          <NumberField
            id="claim-amount"
            name="amountRupees"
            label="Amount Paid (INR)"
            min={1}
            step={1}
            value={amountRupees}
            error={claimErrors.amountRupees}
            onChange={(e) => {
              setClaimErrors((prev) => ({ ...prev, amountRupees: undefined }));
              setAmountRupees(e.target.value);
            }}
            required
          />

          <FileInputField
            id="claim-file"
            name="screenshot"
            label="Payment Screenshot (JPG / PNG / WebP)"
            helper="Upload your GPay / PhonePe / Paytm payment screenshot"
            accept="image/*"
            onFileChange={(file) => {
              setClaimErrors((prev) => ({ ...prev, utrNumber: undefined }));
              setScreenshot(file);
            }}
          />

          <InputField
            id="claim-utr"
            name="utrNumber"
            label="12-Digit UTR / UPI Ref No. (optional if screenshot uploaded)"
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

          <Button type="submit" loading={submitting} className="w-full">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            I Have Paid — Submit Proof
          </Button>
        </form>
      </BottomSheet>
    </>
  );
}
