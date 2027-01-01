"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/keyframery/alert";
import { Badge } from "@/components/keyframery/badge";
import { AlertTriangle, ShieldAlert, Trash2 } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAvatar,
  BottomSheet,
  Button,
  CheckboxField,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import { formatINR } from "@/lib/clientFormat.js";

/**
 * Reusable soft-delete modal for Tenant & Warden accounts (Owner-only).
 * Instructs the Owner clearly if the tenant has a held Security Deposit, offering a direct
 * shortcut to Checkout & Deposit Settlement plus a deliberate override checkbox for errors.
 */
export function SoftDeleteAccountSheet({
  account,
  open,
  onClose,
  onDeleted,
  onGoToCheckout = null,
}) {
  const { showToast } = useToast();
  const [reason, setReason] = useState("");
  const [ackDepositOverride, setAckDepositOverride] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setReason("");
      setAckDepositOverride(false);
    }
  }, [open, account?._id]);

  const isTenant = account?.role === "TENANT";
  const hasBed = Boolean(isTenant && account?.currentBedId);
  const outstandingPaise = Number(account?.outstandingPaise || 0);
  const depositPaise = isTenant ? Number(account?.securityDeposit || 0) : 0;
  const depositStatus = account?.depositStatus || (depositPaise > 0 ? "HELD" : "NOT_APPLICABLE");
  const hasUnsettledDeposit =
    isTenant &&
    depositPaise > 0 &&
    ["HELD", "REFUND_PENDING", "PENDING_COLLECTION"].includes(depositStatus);

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!account?._id) return;
    if (hasUnsettledDeposit && !ackDepositOverride) {
      showToast("Please use Checkout to settle the deposit, or confirm the override checkbox.", "error");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/accounts/${account._id}`, {
        method: "DELETE",
        body: { reason: reason.trim() },
      });
      showToast(
        `${account.name} moved to Deleted Accounts. Recover within 48 hours to prevent permanent deletion.`
      );
      onClose?.();
      onDeleted?.(res);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={Boolean(open && account)}
      onClose={() => {
        if (!busy) onClose?.();
      }}
      title={`Delete ${isTenant ? "Tenant" : "Warden"} Account`}
      subtitle="Moves this account to Deleted Accounts for 48 hours before permanent deletion."
    >
      {account && (
        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border bg-background/60 p-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <AppAvatar name={account.name} src={account.profilePhotoUrl} sizeClass="h-10 w-10" />
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold text-foreground">
                  {account.name}
                </p>
                <p className="tabular-nums text-xs text-muted-foreground">
                  {account.phone}
                  {isTenant && account.roomNumber
                    ? ` · Room ${account.roomNumber} Bed ${account.bedNumber || "-"}`
                    : ""}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary">{account.role}</Badge>
              <StatusPill status={account.status} />
            </div>
          </div>

          {hasUnsettledDeposit && (
            <div className="space-y-3 rounded-2xl border border-warning/40 bg-warning-soft/70 p-3.5 text-xs">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-display text-sm font-bold text-foreground">
                    Security Deposit Action Required: {formatINR(depositPaise)}
                  </p>
                  <p className="leading-relaxed text-foreground/90">
                    {depositStatus === "PENDING_COLLECTION"
                      ? `This tenant has a pending security deposit agreement of ${formatINR(depositPaise)}.`
                      : depositStatus === "REFUND_PENDING"
                        ? `A refund of ${formatINR(depositPaise)} is still marked pending payout.`
                        : `This tenant has ${formatINR(depositPaise)} deposited on hold. Pay out or settle this deposit using Checkout before detaching the bed.`}
                  </p>
                </div>
              </div>
              {onGoToCheckout && hasBed && (
                <Button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    onGoToCheckout(account);
                  }}
                  className="w-full"
                >
                  Go to Checkout &amp; Settle Deposit
                </Button>
              )}
              <CheckboxField
                checked={ackDepositOverride}
                onCheckedChange={setAckDepositOverride}
                label={`I understand ${formatINR(depositPaise)} remains recorded on the Deposit Ledger (use only for duplicate/test entries)`}
              />
            </div>
          )}

          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <AlertDescription className="space-y-1.5 text-xs leading-relaxed">
              <p>
                <strong>Immediate effect:</strong> Login is disabled and all active sessions on
                every device will be revoked right away.
              </p>
              {hasBed && (
                <p>
                  <strong>Bed release:</strong> Room {account.roomNumber} Bed{" "}
                  {account.bedNumber || "-"} will be marked <strong>VACANT</strong> immediately.
                </p>
              )}
              {outstandingPaise > 0 && (
                <p>
                  <strong>Unpaid dues ({formatINR(outstandingPaise)}):</strong> Consider using{" "}
                  <strong>Checkout</strong> first to settle dues cleanly.
                </p>
              )}
              <p>
                <strong>Auto-purge:</strong> If not recovered within <strong>2 days (48 hours)</strong>,
                this account will be permanently deleted. Immutable financial ledger and audit logs
                are preserved.
              </p>
            </AlertDescription>
          </Alert>

          <TextareaField
            id="soft-delete-reason"
            name="reason"
            label="Reason for Deletion (optional)"
            placeholder="e.g., Duplicate entry, test account, staff left..."
            rows={2}
            maxLength={300}
            value={reason}
            onValueChange={setReason}
          />

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={onClose}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={busy}
              disabled={hasUnsettledDeposit && !ackDepositOverride}
              className="w-full sm:w-auto"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Move to Deleted Accounts
            </Button>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
