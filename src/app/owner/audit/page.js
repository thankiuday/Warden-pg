"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { Toolbar } from "@/components/keyframery/toolbar";
import {
  Waterfall,
  WaterfallAxis,
  WaterfallBar,
  WaterfallCell,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallRow,
  WaterfallRowHeader,
} from "@ui-sdk/react/waterfall";
import { Archive, Database, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppPagination,
  AppTimeline,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  InputField,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import { formatDateTimeIST } from "@/lib/clientFormat.js";

const LOGS_PAGE_SIZE = 12;

export default function OwnerAuditAndBackupsPage() {
  const { showToast } = useToast();
  const [logs, setLogs] = useState([]);
  const [backups, setBackups] = useState([]);
  const [jobRuns, setJobRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [runningAction, setRunningAction] = useState("");
  const [confirmAction, setConfirmAction] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [logRes, bkpRes] = await Promise.all([
        apiFetch("/api/audit-logs?limit=150"),
        apiFetch("/api/backups"),
      ]);
      setLogs(logRes.logs || []);
      setBackups(bkpRes.backups || []);
      setJobRuns(bkpRes.jobRuns || []);
    } catch (err) {
      setLoadError(err.message || "Could not load audit logs and backups.");
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const triggerManual = async (action) => {
    setRunningAction(action);
    try {
      await apiFetch("/api/backups", {
        method: "POST",
        body: { action },
      });
      showToast(
        action === "RUN_BACKUP"
          ? "Encrypted backup completed & verified"
          : "Month-end Cloudinary archival completed"
      );
      setConfirmAction("");
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setRunningAction("");
    }
  };

  const filteredLogs = useMemo(() => {
    const q = actionFilter.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.summary.toLowerCase().includes(q) ||
        (l.actorName || "").toLowerCase().includes(q)
    );
  }, [logs, actionFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredLogs.length / LOGS_PAGE_SIZE));
  const pagedLogs = filteredLogs.slice(
    (page - 1) * LOGS_PAGE_SIZE,
    page * LOGS_PAGE_SIZE
  );

  const waterfallItems = useMemo(() => {
    if (!jobRuns.length) return [];
    const slice = jobRuns.slice(0, 8);
    const minStart = Math.min(...slice.map((j) => new Date(j.startedAt).getTime()));
    return slice.map((j) => {
      const startMs = Math.max(0, new Date(j.startedAt).getTime() - minStart);
      const endMs = j.finishedAt
        ? new Date(j.finishedAt).getTime()
        : new Date(j.startedAt).getTime() + 50;
      const durationMs = Math.max(25, endMs - new Date(j.startedAt).getTime());
      return {
        value: j._id,
        label: j.jobName,
        start: Math.round(startMs),
        duration: Math.round(durationMs),
        status: j.status,
        runKey: j.runKey,
      };
    });
  }, [jobRuns]);

  const backupsCard = (
    <Card className="h-full">
      <h2 className="font-display text-sm font-bold text-foreground">
        Offsite Backups &amp; Exports
      </h2>
      <div className="mt-3 divide-y divide-border">
        {backups.length === 0 ? (
          <p className="py-4 text-xs text-muted-foreground">No backup records yet.</p>
        ) : (
          backups.map((b) => (
            <div key={b._id} className="flex items-start justify-between gap-2 py-2.5 text-xs">
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">{b.backupKey}</p>
                <p className="text-muted-foreground">
                  {b.type} · {formatDateTimeIST(b.createdAt)}
                </p>
                {b.errorMessage && <p className="text-danger">{b.errorMessage}</p>}
              </div>
              <StatusPill status={b.status} />
            </div>
          ))
        )}
      </div>
    </Card>
  );

  const jobsCard = (
    <Card className="h-full space-y-3">
      <h2 className="font-display text-sm font-bold text-foreground">
        Scheduled Worker Job Timing (Waterfall)
      </h2>
      {waterfallItems.length === 0 ? (
        <p className="py-4 text-xs text-muted-foreground">No scheduled jobs recorded yet.</p>
      ) : (
        <>
          <Waterfall
            aria-label="Background job execution trace"
            items={waterfallItems}
            getBarLabel={(item, { duration }) => `${item.label}: ${duration}ms`}
            className="w-full text-xs"
          >
            <WaterfallHeaderRow className="grid grid-cols-[1.3fr_0.8fr_1.4fr] items-center gap-2 border-b border-border pb-2 text-[11px] font-semibold text-muted-foreground">
              <WaterfallColumnHeader>Job</WaterfallColumnHeader>
              <WaterfallColumnHeader>Status</WaterfallColumnHeader>
              <WaterfallColumnHeader aria-label="Duration timeline">
                <WaterfallAxis maxTicks={3} />
              </WaterfallColumnHeader>
            </WaterfallHeaderRow>
            <div className="divide-y divide-border">
              {waterfallItems.map((item) => (
                <WaterfallRow
                  key={item.value}
                  value={item.value}
                  className="grid grid-cols-[1.3fr_0.8fr_1.4fr] items-center gap-2 py-2"
                >
                  <WaterfallRowHeader className="truncate font-semibold text-foreground">
                    {item.label}
                  </WaterfallRowHeader>
                  <WaterfallCell>
                    <StatusPill status={item.status} />
                  </WaterfallCell>
                  <WaterfallBar className="h-3 rounded-full bg-primary/80" />
                </WaterfallRow>
              ))}
            </div>
          </Waterfall>
        </>
      )}
    </Card>
  );

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Audit History, Archives & Encrypted Backups"
          description="Offsite Cloudinary archives (28-day DB backup retention) and immutable operational logs."
          actions={
            <Toolbar aria-label="Backup and archive triggers" className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <Button
                variant="secondary"
                loading={runningAction === "RUN_ARCHIVE"}
                onClick={() => setConfirmAction("RUN_ARCHIVE")}
                className="text-xs sm:text-sm"
              >
                <Archive className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                <span className="truncate">Run Archive</span>
              </Button>
              <Button
                loading={runningAction === "RUN_BACKUP"}
                onClick={() => setConfirmAction("RUN_BACKUP")}
                className="text-xs sm:text-sm"
              >
                <Database className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                <span className="truncate">Run Backup</span>
              </Button>
            </Toolbar>
          }
        />

        {loading ? (
          <SkeletonCard lines={5} />
        ) : loadError ? (
          <ErrorState
            title="Could not load audit history"
            message={loadError}
            onRetry={loadAll}
          />
        ) : (
          <>
            {/* Mobile stacked / Desktop Resizable Split Pane */}
            <div className="grid gap-4 lg:hidden">
              {backupsCard}
              {jobsCard}
            </div>
            <div className="hidden lg:block">
              <Resizable className="flex min-h-[260px] gap-2">
                <ResizablePanel defaultSize={48} minSize={30}>
                  {backupsCard}
                </ResizablePanel>
                <ResizableHandle
                  aria-label="Resize backup and job panels"
                  className="w-1.5 cursor-col-resize rounded-full bg-border hover:bg-primary"
                />
                <ResizablePanel defaultSize={52} minSize={30}>
                  {jobsCard}
                </ResizablePanel>
              </Resizable>
            </div>

            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-display text-sm font-bold text-foreground">
                  <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                  Activity &amp; Security Audit Timeline ({filteredLogs.length})
                </h2>
                <div className="w-full sm:w-64">
                  <InputField
                    id="audit-filter"
                    aria-label="Filter audit logs by action, user, or summary"
                    clearable
                    placeholder="Filter by action, user, summary…"
                    value={actionFilter}
                    onValueChange={(v) => {
                      setActionFilter(v);
                      setPage(1);
                    }}
                  />
                </div>
              </div>

              {pagedLogs.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">No matching audit logs.</p>
              ) : (
                <AppTimeline
                  ariaLabel="Security and operational audit log"
                  items={pagedLogs.map((l) => ({
                    id: l._id,
                    title: `${l.action} · ${l.actorName} (${l.actorRole})`,
                    time: formatDateTimeIST(l.createdAt),
                    description: l.summary,
                    tone: l.action.includes("FAILED") || l.action.includes("LOCKED") ? "danger" : "primary",
                  }))}
                />
              )}

              <AppPagination
                page={page}
                pageCount={pageCount}
                onPageChange={setPage}
                ariaLabel="Audit log pagination"
              />
            </Card>
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction("")}
        title={
          confirmAction === "RUN_BACKUP"
            ? "Run Encrypted Database Backup?"
            : "Run Month-End Cloudinary Archival?"
        }
        message={
          confirmAction === "RUN_BACKUP"
            ? "This runs mongodump, encrypts the gzip archive with AES-256-GCM, and uploads it to Cloudinary."
            : "This uploads unarchived receipts, bills, and complaint photos to Cloudinary, verifies them, and generates the monthly Excel report."
        }
        confirmLabel={confirmAction === "RUN_BACKUP" ? "Start Backup" : "Start Archival"}
        variant="primary"
        loading={Boolean(runningAction)}
        onConfirm={() => triggerManual(confirmAction)}
      />
    </>
  );
}
