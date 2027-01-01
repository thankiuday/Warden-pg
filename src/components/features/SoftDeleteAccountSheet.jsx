"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/keyframery/alert";
import { Badge } from "@/components/keyframery/badge";
import { AlertTriangle, Trash2 } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAvatar,
  BottomSheet,
  Button,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import { formatINR } from "@/lib/clientFormat.js";

/**
 * Reusable soft-delete modal for Tenant & Warden accounts (Owner-only).
 * Uses Keyframery Dialog with presentation="auto" (bottom sheet on mobile, centered dialog on desktop).
 */
export function SoftDeleteAccountSheet({ account, open, onClose, onDeleted }) {
  const { showToast } = useToast();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setReason("");
    }
  }, [open, account?._id]);

  const isTenant = account?.role === "TENANT";
  const hasBed = Boolean(isTenant && account?.currentBedId);
  const outstandingPaise = Number(account?.outstandingPaise || 0);

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!account?._id) return;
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
                  <strong>Unpaid dues ({formatINR(outstandingPaise)}):</strong> If you need to
                  settle a security deposit or refund, consider using <strong>Checkout</strong>{" "}
                  first.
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
