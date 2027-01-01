"use client";

import { useCallback, useEffect, useState } from "react";
import { Camera, CheckCircle2, Eye, QrCode, Upload, Users, Zap } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  BottomSheet,
  Button,
  EmptyState,
  ErrorState,
  FileInputField,
  InputField,
  RadioGroupField,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  CopyChipButton,
  FeedSkeleton,
  MediaPreviewSheet,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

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

export function TenantAcBillsSection({ onUnpaidCountChange }) {
  const { showToast, isOnline } = useToast();
  const [bills, setBills] = useState([]);
  const [payments, setPayments] = useState([]);
  const [receivers, setReceivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [payBill, setPayBill] = useState(null);
  const [paymentScope, setPaymentScope] = useState("SELF");
  const [utrNumber, setUtrNumber] = useState("");
  const [screenshot, setScreenshot] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewMedia, setPreviewMedia] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch("/api/ac-bills");
      const nextBills = res.bills || [];
      setBills(nextBills);
      setPayments(res.payments || []);
      setReceivers(res.receivers || []);
      onUnpaidCountChange?.(Number(res.unpaidCount || 0));
    } catch (err) {
      setLoadError(err.message || "Could not load AC electricity bills.");
    } finally {
      setLoading(false);
    }
  }, [onUnpaidCountChange]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const ownerReceiver = receivers[0] || null;

  const openPaySheet = (bill) => {
    setPayBill(bill);
    // Default to SELF if unpaid, else ALL_ROOMMATES if user wants to cover remaining unpaid roommates
    setPaymentScope(bill.myShare?.status === "UNPAID" ? "SELF" : "ALL_ROOMMATES");
    setUtrNumber("");
    setScreenshot(null);
  };

  const selectedAmountPaise = payBill
    ? paymentScope === "ALL_ROOMMATES"
      ? Number(payBill.unpaidTotalPaise || 0)
      : Number(payBill.myShare?.amountPaise || 0)
    : 0;
  const selectedAmountRupees = selectedAmountPaise / 100;

  const upiLinks =
    payBill && ownerReceiver
      ? buildUpiLinks({
          upiId: ownerReceiver.upiId,
          receiverName: ownerReceiver.receiverName,
          amountRupees: selectedAmountRupees,
          note: `AC Bill Room ${payBill.roomNumber} ${payBill.periodLabel}`,
        })
      : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isOnline) {
      showToast("You are offline. Reconnect to submit payment proof.", "error");
      return;
    }
    if (!payBill) return;
    const cleanUtr = utrNumber.trim().toUpperCase();
    if (!screenshot && !cleanUtr) {
      showToast("Upload your payment screenshot or enter the 12-digit UTR number.", "error");
      return;
    }
    if (cleanUtr && !/^\d{12}$/.test(cleanUtr)) {
      showToast("UTR number must be exactly 12 digits.", "error");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("paymentScope", paymentScope);
      if (ownerReceiver?._id) fd.append("receiverId", ownerReceiver._id);
      if (cleanUtr) fd.append("utrNumber", cleanUtr);
      if (screenshot) fd.append("screenshot", screenshot);

      await apiFetch(`/api/ac-bills/${payBill._id}/payments`, { method: "POST", body: fd });
      showToast("AC bill payment proof submitted for Owner approval!");
      setPayBill(null);
      setUtrNumber("");
      setScreenshot(null);
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <FeedSkeleton count={3} />;
  if (loadError) return <ErrorState message={loadError} onRetry={loadData} />;

  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
        AC room electricity bills are separate from your monthly rent. You can pay only your share or cover all unpaid roommates together.
      </p>

      {bills.length === 0 ? (
        <EmptyState
          icon={Zap}
          title="No AC electricity bills yet"
          description="When the PG Owner approves and sends an AC room bill, it will appear here."
        />
      ) : (
        <div className="space-y-3">
          {bills.map((bill) => {
            const myUnpaid = bill.myShare?.status === "UNPAID";
            const canPayAny = myUnpaid || bill.unpaidRoommatesCount > 0;
            return (
              <div
                key={bill._id}
                className="space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-foreground">
                        Room {bill.roomNumber} · {bill.periodLabel}
                      </h3>
                      <StatusPill status={bill.myShare?.status || bill.status} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {bill.entryMode === "DIRECT_UNITS"
                        ? `${bill.unitsConsumed} units`
                        : `${bill.previousReading} → ${bill.currentReading} (${bill.unitsConsumed} units)`}{" "}
                      @ {formatINR(bill.ratePerUnitPaise)}/unit · Total {formatINR(bill.totalBillPaise)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      Your Share
                    </p>
                    <p className="tabular-nums text-lg font-bold text-foreground">
                      {formatINR(bill.myShare?.amountPaise || 0)}
                    </p>
                  </div>
                </div>

                {bill.hasPhoto ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewMedia({
                        url: bill.photoUrl,
                        title: `Room ${bill.roomNumber} Meter Photo (${bill.periodLabel})`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary underline"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    View Meter Photo
                  </button>
                ) : null}

                {/* Roommate split status */}
                <div className="space-y-1.5 rounded-xl bg-muted/40 p-2.5 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Users className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    Room Split ({bill.roommates.length} tenant{bill.roommates.length === 1 ? "" : "s"})
                  </p>
                  {bill.roommates.map((rm) => (
                    <div key={rm.tenantId} className="flex items-center justify-between gap-2">
                      <span className={rm.isSelf ? "font-bold text-foreground" : "text-muted-foreground"}>
                        {rm.isSelf ? "You" : rm.tenantName} (Bed {rm.bedNumber})
                        {rm.status === "PAID" && rm.paidByTenantName && rm.paidByTenantName !== rm.tenantName
                          ? ` · paid by ${rm.paidByTenantName}`
                          : ""}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums font-semibold">{formatINR(rm.amountPaise)}</span>
                        <StatusPill status={rm.status} />
                      </div>
                    </div>
                  ))}
                </div>

                {bill.myShare?.status === "PAID" && bill.myShare?.receiptNumber ? (
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-success">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Approved · Receipt {bill.myShare.receiptNumber}
                    {bill.myShare.paidByTenantName ? ` (by ${bill.myShare.paidByTenantName})` : ""}
                  </p>
                ) : null}

                {canPayAny ? (
                  <Button onClick={() => openPaySheet(bill)} className="w-full">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {myUnpaid
                      ? "Pay AC Bill"
                      : `Pay Remaining (${bill.unpaidRoommatesCount} roommate${bill.unpaidRoommatesCount === 1 ? "" : "s"})`}
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* AC Payment History */}
      {payments.length > 0 ? (
        <div className="space-y-2 pt-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            AC Bill Payment History
          </h3>
          <div className="space-y-2">
            {payments.map((p) => (
              <div
                key={p._id}
                className="space-y-1.5 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-foreground">
                      Room {p.roomNumber} · {p.periodLabel}
                    </p>
                    <p className="text-muted-foreground">
                      {p.paymentScope === "ALL_ROOMMATES"
                        ? `Covered ${p.coveredShares.length} roommate(s)`
                        : "Own share"}{" "}
                      · {p.isPayer ? "Paid by you" : `Paid by ${p.payerTenantName}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="tabular-nums text-sm font-bold text-foreground">
                      {formatINR(p.amountPaidPaise)}
                    </p>
                    <StatusPill status={p.status} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                  <span>{formatDateDDMMMYYYY(p.createdAt)}</span>
                  {p.utrNumber ? <span className="font-mono">UTR: {p.utrNumber}</span> : null}
                  {p.receiptNumber ? (
                    <a
                      href={`/api/ac-bills/payments/${p._id}/receipt`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-success underline"
                    >
                      Receipt: {p.receiptNumber}
                    </a>
                  ) : null}
                  {p.hasProofFile ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewMedia({
                          url: p.proofUrl,
                          title: `AC Payment Proof (${p.periodLabel})`,
                        })
                      }
                      className="inline-flex items-center gap-1 font-semibold text-primary underline"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      View Proof
                    </button>
                  ) : null}
                </div>

                {p.rejectionReason ? (
                  <p className="rounded-lg bg-danger-soft px-2.5 py-1.5 text-danger">
                    Rejected: {p.rejectionReason}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Pay AC Bill Sheet */}
      <BottomSheet
        open={Boolean(payBill)}
        onClose={() => !submitting && setPayBill(null)}
        title={payBill ? `Pay AC Bill — Room ${payBill.roomNumber}` : "Pay AC Bill"}
        subtitle={
          payBill
            ? `${payBill.periodLabel} · Proof goes to the PG Owner for approval.`
            : ""
        }
      >
        {payBill ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <RadioGroupField
              label="Who are you paying for?"
              name="acPaymentScope"
              value={paymentScope}
              onValueChange={setPaymentScope}
              options={[
                ...(payBill.myShare?.status === "UNPAID"
                  ? [
                      {
                        value: "SELF",
                        label: `Only my share — ${formatINR(payBill.myShare.amountPaise)}`,
                        description: "Roommates will pay their own shares separately.",
                      },
                    ]
                  : []),
                ...(payBill.unpaidRoommatesCount > 0
                  ? [
                      {
                        value: "ALL_ROOMMATES",
                        label: `All unpaid roommates (${payBill.unpaidRoommatesCount}) — ${formatINR(payBill.unpaidTotalPaise)}`,
                        description:
                          "Marks everyone's unpaid share as pending until Owner approves.",
                      },
                    ]
                  : []),
              ]}
            />

            {ownerReceiver ? (
              <div className="space-y-3 rounded-2xl border border-border bg-muted/40 p-3 text-center">
                {ownerReceiver.qrUrl ? (
                  <img
                    src={ownerReceiver.qrUrl}
                    alt={`${ownerReceiver.receiverName} UPI QR`}
                    className="mx-auto h-40 w-40 rounded-xl bg-white object-contain p-1 ring-1 ring-border"
                  />
                ) : (
                  <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-xl bg-muted">
                    <QrCode className="h-8 w-8 text-muted-foreground" />
                  </div>
                )}
                <div>
                  <p className="text-sm font-bold text-foreground">{ownerReceiver.receiverName}</p>
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      {ownerReceiver.upiId}
                    </span>
                    <CopyChipButton text={ownerReceiver.upiId} label="Copy UPI" />
                  </div>
                </div>
                {upiLinks ? (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <a
                      href={upiLinks.gpay}
                      className="rounded-xl border border-border bg-surface py-2 text-xs font-bold text-foreground"
                    >
                      GPay
                    </a>
                    <a
                      href={upiLinks.phonepe}
                      className="rounded-xl border border-border bg-surface py-2 text-xs font-bold text-foreground"
                    >
                      PhonePe
                    </a>
                    <a
                      href={upiLinks.paytm}
                      className="rounded-xl border border-border bg-surface py-2 text-xs font-bold text-foreground"
                    >
                      Paytm
                    </a>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning">
                Owner UPI QR is not configured yet. Please contact the PG Owner.
              </p>
            )}

            <FileInputField
              id="ac-pay-ss"
              label="Payment Screenshot"
              accept="image/jpeg,image/png,image/webp"
              onFileChange={setScreenshot}
            />

            <InputField
              id="ac-pay-utr"
              label="12-Digit UTR / Reference Number"
              value={utrNumber}
              onValueChange={(v) => setUtrNumber(String(v).replace(/\D/g, "").slice(0, 12))}
              placeholder="e.g., 435219876543"
              helper="Provide screenshot, 12-digit UTR, or both."
            />

            <SheetFooterBar>
              <Button variant="secondary" disabled={submitting} onClick={() => setPayBill(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                loading={submitting}
                disabled={!ownerReceiver || selectedAmountPaise <= 0}
                className="flex-1"
              >
                Submit {formatINR(selectedAmountPaise)} Proof
              </Button>
            </SheetFooterBar>
          </form>
        ) : null}
      </BottomSheet>

      <MediaPreviewSheet
        open={Boolean(previewMedia)}
        onClose={() => setPreviewMedia(null)}
        src={previewMedia?.url || ""}
        title={previewMedia?.title || "Preview"}
      />
    </div>
  );
}
