"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, LifeBuoy, Lock, Play } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppTimeline,
  BottomSheet,
  Button,
  EmptyState,
  ErrorState,
  SelectField,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import {
  FeedSkeleton,
  HorizontalChipRail,
  MediaPreviewSheet,
  PullToRefresh,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { formatDateTimeIST } from "@/lib/clientFormat.js";

const LOAD_STEP = 10;

const QUICK_REPLIES = [
  "Checking today",
  "Plumber / technician assigned",
  "Part ordered — updating soon",
  "Issue resolved, please verify",
];

export function TicketsManager({ role = "OWNER", stickyTopClass }) {
  const { showToast } = useToast();
  const [allTickets, setAllTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [statusFilter, setStatusFilter] = useState(role === "WARDEN" ? "ACTIVE" : "ALL");
  const [visibleCount, setVisibleCount] = useState(LOAD_STEP);

  const [selected, setSelected] = useState(null);
  const [nextStatus, setNextStatus] = useState("IN_PROGRESS");
  const [reply, setReply] = useState("");
  const [saving, setSaving] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState(null);

  const loadTickets = useCallback(async (signal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch("/api/tickets?status=ALL", { signal });
      setAllTickets(res.tickets || []);
      setVisibleCount(LOAD_STEP);
    } catch (err) {
      if (err?.errorCode === "ABORTED") return;
      setLoadError(err.message || "Could not load complaints.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadTickets(controller.signal);
    return () => controller.abort();
  }, [loadTickets]);

  const counts = useMemo(() => {
    const c = {
      ACTIVE: 0,
      PRIVATE: 0,
      OPEN: 0,
      IN_PROGRESS: 0,
      REOPENED: 0,
      RESOLVED: 0,
      ALL: allTickets.length,
    };
    for (const t of allTickets) {
      if (t.status !== "RESOLVED") c.ACTIVE += 1;
      if (t.isPrivateToOwner) c.PRIVATE += 1;
      if (t.status in c) c[t.status] += 1;
    }
    return c;
  }, [allTickets]);

  // Urgent tickets float to top inside active queues
  const filteredTickets = useMemo(() => {
    const list = allTickets.filter((t) => {
      if (statusFilter === "ALL") return true;
      if (statusFilter === "ACTIVE") return t.status !== "RESOLVED";
      if (statusFilter === "PRIVATE") return Boolean(t.isPrivateToOwner);
      return t.status === statusFilter;
    });
    return [...list].sort((a, b) => {
      const aUrg = a.urgency === "URGENT" && a.status !== "RESOLVED" ? 0 : 1;
      const bUrg = b.urgency === "URGENT" && b.status !== "RESOLVED" ? 0 : 1;
      if (aUrg !== bUrg) return aUrg - bUrg;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [allTickets, statusFilter]);

  const displayedTickets = filteredTickets.slice(0, visibleCount);
  const remaining = Math.max(0, filteredTickets.length - displayedTickets.length);

  const openDetail = (t) => {
    setSelected(t);
    setNextStatus(
      t.status === "RESOLVED"
        ? "RESOLVED"
        : t.status === "OPEN" || t.status === "REOPENED"
          ? "IN_PROGRESS"
          : t.status
    );
    setReply(t.staffReply || "");
  };

  const handleQuickStatus = async (e, ticket, status) => {
    e?.stopPropagation?.();
    setSaving(true);
    try {
      await apiFetch(`/api/tickets/${ticket._id}`, {
        method: "PATCH",
        body: { status, staffReply: ticket.staffReply || "" },
      });
      showToast(`Ticket marked ${status.replace(/_/g, " ").toLowerCase()}`);
      setSelected(null);
      await loadTickets();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await apiFetch(`/api/tickets/${selected._id}`, {
        method: "PATCH",
        body: { status: nextStatus, staffReply: reply },
      });
      showToast("Ticket updated");
      setSelected(null);
      await loadTickets();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const chipOptions = [
    { value: "ACTIVE", label: "Active", count: counts.ACTIVE, urgent: true },
    ...(role === "OWNER"
      ? [{ value: "PRIVATE", label: "Private", icon: Lock, count: counts.PRIVATE, urgent: true }]
      : []),
    { value: "OPEN", label: "Open", count: counts.OPEN },
    { value: "IN_PROGRESS", label: "In Progress", count: counts.IN_PROGRESS },
    { value: "REOPENED", label: "Reopened", count: counts.REOPENED },
    { value: "RESOLVED", label: "Resolved", count: counts.RESOLVED },
    { value: "ALL", label: "All", count: counts.ALL },
  ];

  return (
    <PullToRefresh onRefresh={() => loadTickets()}>
      <div className="space-y-3.5">
        <HorizontalChipRail
          sticky
          stickyTopClass={stickyTopClass}
          ariaLabel="Filter complaints"
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v || "ACTIVE");
            setVisibleCount(LOAD_STEP);
          }}
          options={chipOptions}
        />

        {loading ? (
          <FeedSkeleton rows={5} withChips={false} />
        ) : loadError ? (
          <ErrorState
            title="Could not load complaints"
            message={loadError}
            onRetry={() => loadTickets()}
          />
        ) : filteredTickets.length === 0 ? (
          <EmptyState
            icon={LifeBuoy}
            title="No tickets in this queue"
            description={
              role === "WARDEN"
                ? "Assigned maintenance and operational tickets appear here."
                : "All tenant tickets including private Owner escalations appear here."
            }
          />
        ) : (
          <div className="space-y-2.5">
            {displayedTickets.map((t) => {
              const isUrgent = t.urgency === "URGENT" && t.status !== "RESOLVED";
              return (
                <div
                  key={t._id}
                  onClick={() => openDetail(t)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openDetail(t);
                    }
                  }}
                  className={`tap-press overflow-hidden rounded-2xl border bg-surface shadow-card transition hover:border-primary/30 ${
                    isUrgent ? "border-l-4 border-l-danger border-border/80" : "border-border/80"
                  }`}
                >
                  <div className="flex items-start gap-3 p-3.5">
                    {t.imageUrl ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewPhoto({
                            src: t.imageUrl,
                            title: t.ticketCode,
                            subtitle: t.subject,
                          });
                        }}
                        aria-label={`View photo for ${t.ticketCode}`}
                        className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-border bg-muted"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={t.imageUrl} alt="" className="h-full w-full object-cover" />
                        <span className="absolute inset-x-0 bottom-0 flex justify-center bg-slate-950/55 py-0.5 text-white">
                          <Eye className="h-2.5 w-2.5" aria-hidden="true" />
                        </span>
                      </button>
                    ) : null}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="tabular-nums text-[11px] font-bold text-muted-foreground">
                            {t.ticketCode}
                          </span>
                          {isUrgent && (
                            <StatusPill status="URGENT" className="h-5 px-2 text-[10px]" />
                          )}
                          {t.isPrivateToOwner && (
                            <span className="inline-flex h-5 items-center gap-1 rounded-full bg-primary-soft px-2 text-[10px] font-bold text-primary">
                              <Lock className="h-2.5 w-2.5" aria-hidden="true" /> Private
                            </span>
                          )}
                        </div>
                        <StatusPill status={t.status} className="h-5 shrink-0 px-2 text-[10px]" />
                      </div>

                      <h3 className="mt-1 truncate font-display text-sm font-bold text-foreground">
                        {t.subject}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {t.description}
                      </p>

                      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="truncate">
                          {t.tenantName} · Rm {t.roomNumber || "-"}/{t.bedNumber || "-"}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {(t.status === "OPEN" || t.status === "REOPENED") && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={(e) => handleQuickStatus(e, t, "IN_PROGRESS")}
                              className="tap-press inline-flex min-h-[30px] items-center gap-1 rounded-full bg-primary-soft px-2.5 text-[11px] font-bold text-primary"
                            >
                              <Play className="h-2.5 w-2.5" aria-hidden="true" />
                              Start
                            </button>
                          )}
                          {t.status !== "RESOLVED" && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={(e) => handleQuickStatus(e, t, "RESOLVED")}
                              className="tap-press inline-flex min-h-[30px] items-center gap-1 rounded-full bg-success-soft px-2.5 text-[11px] font-bold text-success"
                            >
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Resolve
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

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

        {/* Ticket Detail + Timeline + Reply Sheet */}
        <BottomSheet
          open={Boolean(selected)}
          onClose={() => setSelected(null)}
          title={selected?.subject || "Ticket Details"}
          subtitle={
            selected
              ? `${selected.ticketCode} · ${selected.tenantName} · Rm ${selected.roomNumber || "-"}/${selected.bedNumber || "-"}`
              : ""
          }
        >
          {selected && (
            <form onSubmit={handleUpdate} className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={selected.status} />
                <StatusPill status={selected.urgency} />
                <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                  {selected.category.replace(/_/g, " ")}
                </span>
                {selected.isPrivateToOwner && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary">
                    <Lock className="h-3 w-3" aria-hidden="true" /> Private Owner
                  </span>
                )}
              </div>

              <div className="rounded-2xl bg-background p-3.5 text-sm leading-relaxed text-foreground">
                {selected.description}
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Raised {formatDateTimeIST(selected.createdAt)}
                </p>
              </div>

              {selected.imageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewPhoto({
                      src: selected.imageUrl,
                      title: selected.ticketCode,
                      subtitle: selected.subject,
                    })
                  }
                  className="tap-press flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface py-2.5 text-xs font-bold text-primary hover:bg-primary-soft"
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  View Attached Photo
                </button>
              )}

              {selected.history?.length > 0 && (
                <div className="rounded-2xl border border-border/80 bg-surface p-3.5">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Activity Timeline
                  </p>
                  <AppTimeline
                    ariaLabel={`History for ${selected.ticketCode}`}
                    items={selected.history.map((h, i) => ({
                      id: `${selected._id}-${i}`,
                      title: h.action.replace(/_/g, " "),
                      time: formatDateTimeIST(h.at),
                      description: h.note,
                    }))}
                  />
                </div>
              )}

              <SelectField
                id="tm-status"
                name="status"
                label="Update Status"
                value={nextStatus}
                onValueChange={setNextStatus}
                items={[
                  { value: "OPEN", label: "OPEN" },
                  { value: "IN_PROGRESS", label: "IN PROGRESS" },
                  { value: "RESOLVED", label: "RESOLVED" },
                ]}
              />

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-muted-foreground">
                  Quick replies
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REPLIES.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setReply(chip)}
                      className="tap-press rounded-full border border-border bg-background px-3 py-1.5 text-[11px] font-medium text-foreground hover:border-primary/40 hover:bg-primary-soft"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <TextareaField
                id="tm-reply"
                name="staffReply"
                label="Staff Reply"
                placeholder="Write resolution details or update for the tenant…"
                rows={3}
                value={reply}
                onValueChange={setReply}
              />

              <SheetFooterBar>
                {selected.status !== "RESOLVED" && (
                  <Button
                    type="button"
                    variant="success"
                    disabled={saving}
                    onClick={(e) => handleQuickStatus(e, selected, "RESOLVED")}
                  >
                    Resolve
                  </Button>
                )}
                <Button type="submit" loading={saving} className="flex-1">
                  Save Update
                </Button>
              </SheetFooterBar>
            </form>
          )}
        </BottomSheet>

        <MediaPreviewSheet
          open={Boolean(previewPhoto)}
          onClose={() => setPreviewPhoto(null)}
          src={previewPhoto?.src}
          title={previewPhoto?.title || "Ticket Photo"}
          subtitle={previewPhoto?.subtitle}
        />
      </div>
    </PullToRefresh>
  );
}
