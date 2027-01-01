"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Toolbar } from "@ui-sdk/react/toolbar";
import { Alert, AlertDescription } from "@/components/keyframery/alert";
import { Badge } from "@/components/keyframery/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/keyframery/table";
import {
  AlertTriangle,
  Clock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAvatar,
  AppPagination,
  AppProgress,
  AppSegmentedControl,
  AppTooltip,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  InputField,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  formatDateTimeIST,
  formatINR,
  formatRemainingTime,
} from "@/lib/clientFormat.js";

const PAGE_SIZE = 10;
const GRACE_MS = 48 * 60 * 60 * 1000;

export default function OwnerDeletedAccountsPage() {
  const { showToast } = useToast();
  const [accounts, setAccounts] = useState([]);
  const [summary, setSummary] = useState({ total: 0, tenants: 0, wardens: 0, expiringSoon: 0 });
  const [graceHours, setGraceHours] = useState(48);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [roleFilter, setRoleFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Restore confirmation
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [restoring, setRestoring] = useState(false);

  // Permanent delete confirmation (requires typing DELETE)
  const [purgeTarget, setPurgeTarget] = useState(null);
  const [confirmText, setConfirmText] = useState("");
  const [purging, setPurging] = useState(false);

  const loadDeleted = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) setRefreshing(true);
      setLoadError("");
      try {
        const res = await apiFetch(`/api/accounts/deleted?role=ALL`);
        setAccounts(res.accounts || []);
        setSummary(
          res.summary || { total: 0, tenants: 0, wardens: 0, expiringSoon: 0 }
        );
        setGraceHours(res.graceHours || 48);
      } catch (err) {
        setLoadError(err.message || "Could not load deleted accounts.");
        showToast(err.message, "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadDeleted();
  }, [loadDeleted]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (roleFilter !== "ALL" && acc.role !== roleFilter) return false;
      if (!q) return true;
      return (
        String(acc.name || "").toLowerCase().includes(q) ||
        String(acc.phone || "").includes(q) ||
        String(acc.roomNumber || "").toLowerCase().includes(q)
      );
    });
  }, [accounts, roleFilter, search]);

  useEffect(() => {
    setPage(1);
  }, [roleFilter, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleRestore = async () => {
    if (!restoreTarget?._id) return;
    setRestoring(true);
    try {
      const res = await apiFetch(`/api/accounts/${restoreTarget._id}/restore`, {
        method: "POST",
      });
      if (res?.bedConflict) {
        showToast(
          `${restoreTarget.name} recovered, but their old bed is occupied. Please assign a new bed.`,
          "info"
        );
      } else if (res?.bedReattached && res?.restoredBed) {
        showToast(
          `${restoreTarget.name} recovered & re-attached to Room ${res.restoredBed.roomNumber} Bed ${res.restoredBed.bedNumber}.`
        );
      } else {
        showToast(`${restoreTarget.name} recovered successfully.`);
      }
      setRestoreTarget(null);
      await loadDeleted({ silent: true });
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setRestoring(false);
    }
  };

  const handlePermanentDelete = async (e) => {
    e.preventDefault();
    if (!purgeTarget?._id || confirmText.trim() !== "DELETE") return;
    setPurging(true);
    try {
      await apiFetch(`/api/accounts/${purgeTarget._id}/permanent`, {
        method: "DELETE",
        body: { confirm: "DELETE" },
      });
      showToast(`${purgeTarget.name} has been permanently deleted.`);
      setPurgeTarget(null);
      setConfirmText("");
      await loadDeleted({ silent: true });
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setPurging(false);
    }
  };

  const computeRemainingPct = (acc) => {
    const ms = Number(acc.remainingMs || 0);
    return Math.min(100, Math.max(0, Math.round((ms / GRACE_MS) * 100)));
  };

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Deleted Accounts & Recovery"
          description={`Soft-deleted Tenant and Warden accounts stay here for ${graceHours} hours (2 days) before being automatically permanently deleted.`}
          actions={
            <Button
              variant="secondary"
              loading={refreshing}
              onClick={() => loadDeleted({ silent: true })}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
          }
        />

        {/* KPI Summary Strip */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Pending Deletion</p>
            <p className="tabular-nums font-display text-2xl font-bold text-foreground">
              {summary.total}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {summary.tenants} Tenant{summary.tenants === 1 ? "" : "s"} · {summary.wardens} Warden
              {summary.wardens === 1 ? "" : "s"}
            </p>
          </Card>

          <Card className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Expiring in &lt; 12h</p>
            <p
              className={`tabular-nums font-display text-2xl font-bold ${
                summary.expiringSoon > 0 ? "text-danger" : "text-foreground"
              }`}
            >
              {summary.expiringSoon}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Recover soon to avoid automatic purge
            </p>
          </Card>

          <Card className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Recovery Window</p>
            <p className="tabular-nums flex items-center gap-1.5 font-display text-2xl font-bold text-foreground">
              <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
              {graceHours}h
            </p>
            <p className="text-[11px] text-muted-foreground">
              Immutable ledger &amp; audit logs are retained
            </p>
          </Card>
        </div>

        {/* Main Card */}
        <Card className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Toolbar aria-label="Deleted account filters" className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              <AppSegmentedControl
                ariaLabel="Filter deleted accounts by role"
                value={roleFilter}
                onValueChange={(v) => setRoleFilter(v || "ALL")}
                options={[
                  { value: "ALL", label: `All (${summary.total})` },
                  { value: "TENANT", label: `Tenants (${summary.tenants})` },
                  { value: "WARDEN", label: `Wardens (${summary.wardens})` },
                ]}
              />
            </Toolbar>
            <div className="w-full sm:max-w-xs">
              <InputField
                id="deleted-search"
                name="search"
                aria-label="Search deleted accounts by name, phone, or room"
                clearable
                placeholder="Search name, phone, or room…"
                value={search}
                onValueChange={setSearch}
              />
            </div>
          </div>

          {loading ? (
            <SkeletonCard lines={5} />
          ) : loadError ? (
            <ErrorState
              title="Could not load deleted accounts"
              message={loadError}
              onRetry={() => loadDeleted()}
            />
          ) : paged.length === 0 ? (
            <EmptyState
              icon={Trash2}
              title={
                accounts.length === 0
                  ? "Trash is empty"
                  : "No matching deleted accounts"
              }
              description={
                accounts.length === 0
                  ? "Deleted Tenant and Warden accounts will appear here for 48 hours so you can recover them if needed."
                  : "Try adjusting your search query or role filter."
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account</TableHead>
                      <TableHead>Previous State</TableHead>
                      <TableHead>Deleted Info</TableHead>
                      <TableHead>Time Left</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paged.map((acc) => {
                      const urgent = acc.remainingMs <= 12 * 60 * 60 * 1000;
                      return (
                        <TableRow key={acc._id}>
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <AppAvatar name={acc.name} src={acc.profilePhotoUrl} sizeClass="h-9 w-9" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate font-semibold text-foreground">{acc.name}</p>
                                  <Badge variant="secondary" className="text-[10px]">
                                    {acc.role}
                                  </Badge>
                                </div>
                                <p className="tabular-nums text-[11px] text-muted-foreground">
                                  {acc.phone}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <StatusPill status={acc.previousStatus || "INACTIVE"} />
                              {acc.role === "TENANT" && acc.roomNumber && (
                                <p className="tabular-nums text-[11px] text-muted-foreground">
                                  Room {acc.roomNumber} · Bed {acc.bedNumber || "-"}
                                </p>
                              )}
                              {acc.outstandingPaise > 0 && (
                                <p className="tabular-nums text-[11px] font-semibold text-danger">
                                  Due: {formatINR(acc.outstandingPaise)}
                                </p>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="max-w-[200px] space-y-0.5 text-xs">
                              <p className="tabular-nums text-foreground">
                                {formatDateTimeIST(acc.deletedAt)}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                by {acc.deletedByName}
                              </p>
                              {acc.deleteReason && (
                                <AppTooltip label={acc.deleteReason}>
                                  <p className="truncate text-[11px] italic text-muted-foreground">
                                    &ldquo;{acc.deleteReason}&rdquo;
                                  </p>
                                </AppTooltip>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="min-w-[160px]">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span
                                  className={`tabular-nums font-semibold ${
                                    urgent ? "text-danger" : "text-foreground"
                                  }`}
                                >
                                  {formatRemainingTime(acc.scheduledPurgeAt)}
                                </span>
                                {acc.hasFinancialHistory && (
                                  <AppTooltip label="Ledger entries exist and will be preserved permanently">
                                    <span className="text-[10px] font-medium text-muted-foreground">
                                      Ledger kept
                                    </span>
                                  </AppTooltip>
                                )}
                              </div>
                              <AppProgress
                                value={computeRemainingPct(acc)}
                                max={100}
                                className={urgent ? "[&_[data-slot=progress-indicator]]:bg-danger" : ""}
                              />
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-2">
                              <Button
                                variant="secondary"
                                disabled={acc.isExpired}
                                onClick={() => setRestoreTarget(acc)}
                                className="min-h-[36px] px-3 text-xs"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                Recover
                              </Button>
                              <Button
                                variant="danger"
                                onClick={() => {
                                  setConfirmText("");
                                  setPurgeTarget(acc);
                                }}
                                className="min-h-[36px] px-3 text-xs"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Delete Forever
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Card Grid */}
              <div className="grid gap-3 md:hidden">
                {paged.map((acc) => {
                  const urgent = acc.remainingMs <= 12 * 60 * 60 * 1000;
                  return (
                    <div
                      key={acc._id}
                      className="space-y-3 rounded-xl border border-border bg-background/50 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <AppAvatar name={acc.name} src={acc.profilePhotoUrl} />
                          <div className="min-w-0">
                            <p className="truncate font-display text-sm font-bold text-foreground">
                              {acc.name}
                            </p>
                            <p className="tabular-nums text-xs text-muted-foreground">
                              {acc.phone} · {acc.role}
                            </p>
                            {acc.role === "TENANT" && acc.roomNumber && (
                              <p className="tabular-nums text-[11px] text-muted-foreground">
                                Was in Room {acc.roomNumber} · Bed {acc.bedNumber || "-"}
                              </p>
                            )}
                          </div>
                        </div>
                        <StatusPill status="DELETED" />
                      </div>

                      <div className="space-y-1.5 rounded-lg bg-surface p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">Auto-delete countdown</span>
                          <span
                            className={`tabular-nums font-semibold ${
                              urgent ? "text-danger" : "text-foreground"
                            }`}
                          >
                            {formatRemainingTime(acc.scheduledPurgeAt)}
                          </span>
                        </div>
                        <AppProgress
                          value={computeRemainingPct(acc)}
                          max={100}
                          className={urgent ? "[&_[data-slot=progress-indicator]]:bg-danger" : ""}
                        />
                        <p className="tabular-nums text-[11px] text-muted-foreground">
                          Deleted {formatDateTimeIST(acc.deletedAt)} by {acc.deletedByName}
                        </p>
                        {acc.deleteReason && (
                          <p className="text-[11px] italic text-muted-foreground">
                            Reason: &ldquo;{acc.deleteReason}&rdquo;
                          </p>
                        )}
                        {acc.outstandingPaise > 0 && (
                          <p className="tabular-nums text-[11px] font-semibold text-danger">
                            Unpaid dues: {formatINR(acc.outstandingPaise)}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="secondary"
                          disabled={acc.isExpired}
                          onClick={() => setRestoreTarget(acc)}
                          className="w-full text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Recover
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() => {
                            setConfirmText("");
                            setPurgeTarget(acc);
                          }}
                          className="w-full text-xs"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete Now
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <AppPagination
                page={page}
                pageCount={pageCount}
                onPageChange={setPage}
                ariaLabel="Deleted accounts pagination"
              />
            </>
          )}
        </Card>
      </div>

      {/* Restore Confirmation */}
      <ConfirmDialog
        open={Boolean(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
        onConfirm={handleRestore}
        loading={restoring}
        variant="primary"
        confirmLabel="Recover Account"
        title={restoreTarget ? `Recover ${restoreTarget.name}?` : "Recover Account"}
        message={
          restoreTarget
            ? restoreTarget.role === "TENANT" && restoreTarget.roomNumber
              ? `This restores ${restoreTarget.name}'s ${restoreTarget.role} account immediately. If Room ${restoreTarget.roomNumber} Bed ${restoreTarget.bedNumber || "-"} is still vacant, it will be re-attached; otherwise you'll be prompted to assign a new bed.`
              : `This restores ${restoreTarget.name}'s ${restoreTarget.role} account immediately and cancels the scheduled permanent deletion.`
            : ""
        }
      />

      {/* Permanent Delete Forever Confirmation (Type DELETE) */}
      <BottomSheet
        open={Boolean(purgeTarget)}
        onClose={() => {
          if (!purging) {
            setPurgeTarget(null);
            setConfirmText("");
          }
        }}
        title="Permanently Delete Account"
        subtitle="This action cannot be undone and bypasses the 48-hour recovery window."
      >
        {purgeTarget && (
          <form onSubmit={handlePermanentDelete} className="space-y-4">
            <Alert variant="destructive">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <AlertDescription className="space-y-1 text-xs leading-relaxed">
                <p>
                  <strong>{purgeTarget.name}</strong> ({purgeTarget.phone} · {purgeTarget.role})
                  will be permanently removed right now along with their sessions, notifications,
                  and stored KYC file.
                </p>
                {purgeTarget.hasFinancialHistory ? (
                  <p>
                    Historical <strong>ledger entries and audit logs will remain preserved</strong>{" "}
                    for accounting accuracy.
                  </p>
                ) : (
                  <p>Their mobile number will immediately become available for reuse.</p>
                )}
              </AlertDescription>
            </Alert>

            <InputField
              id="confirm-permanent-delete"
              name="confirm"
              label='Type "DELETE" to confirm'
              placeholder="DELETE"
              autoComplete="off"
              value={confirmText}
              onValueChange={setConfirmText}
              required
            />

            {confirmText.length > 0 && confirmText.trim() !== "DELETE" && (
              <p className="flex items-center gap-1.5 text-xs text-danger">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Please type DELETE in all caps to unlock permanent deletion.
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                variant="secondary"
                disabled={purging}
                onClick={() => {
                  setPurgeTarget(null);
                  setConfirmText("");
                }}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="danger"
                loading={purging}
                disabled={confirmText.trim() !== "DELETE"}
                className="w-full sm:w-auto"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete Forever Now
              </Button>
            </div>
          </form>
        )}
      </BottomSheet>
    </>
  );
}
