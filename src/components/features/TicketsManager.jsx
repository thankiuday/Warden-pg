"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Image as ImageIcon, LifeBuoy, Lock, MessageSquare } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppPagination,
  AppSegmentedControl,
  AppTimeline,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorState,
  SelectField,
  SkeletonCard,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import { formatDateTimeIST } from "@/lib/clientFormat.js";

const PAGE_SIZE = 8;

export function TicketsManager({ role = "OWNER" }) {
  const { showToast } = useToast();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const [nextStatus, setNextStatus] = useState("IN_PROGRESS");
  const [reply, setReply] = useState("");
  const [saving, setSaving] = useState(false);
  const [previewTicket, setPreviewTicket] = useState(null);

  const handleQuickStatus = async (ticket, status) => {
    setSaving(true);
    try {
      await apiFetch(`/api/tickets/${ticket._id}`, {
        method: "PATCH",
        body: { status, staffReply: ticket.staffReply || "" },
      });
      showToast(`Ticket marked ${status.replace(/_/g, " ").toLowerCase()}`);
      await loadTickets();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const loadTickets = useCallback(async (signal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch(`/api/tickets?status=${statusFilter}`, { signal });
      setTickets(res.tickets || []);
      setPage(1);
    } catch (err) {
      if (err?.errorCode === "ABORTED") return;
      setLoadError(err.message || "Could not load complaints.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    const controller = new AbortController();
    loadTickets(controller.signal);
    return () => controller.abort();
  }, [loadTickets]);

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

  const pageCount = Math.max(1, Math.ceil(tickets.length / PAGE_SIZE));
  const pagedTickets = tickets.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto pb-0.5">
        <AppSegmentedControl
          ariaLabel="Filter complaints"
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v || "ALL")}
          options={[
            { value: "ALL", label: "ALL" },
            { value: "OPEN", label: "OPEN" },
            { value: "IN_PROGRESS", label: "IN PROGRESS" },
            { value: "REOPENED", label: "REOPENED" },
            { value: "RESOLVED", label: "RESOLVED" },
          ]}
        />
      </div>

      {loading ? (
        <SkeletonCard lines={4} />
      ) : loadError ? (
        <ErrorState title="Could not load complaints" message={loadError} onRetry={() => loadTickets()} />
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title="No tickets found"
          description={
            role === "WARDEN"
              ? "Assigned maintenance and operational tickets appear here."
              : "All tenant tickets including private Owner escalations appear here."
          }
        />
      ) : (
        <div className="space-y-3">
          {pagedTickets.map((t) => (
            <Card key={t._id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums text-xs font-bold text-muted-foreground">
                      {t.ticketCode}
                    </span>
                    <StatusPill status={t.urgency} />
                    {t.isPrivateToOwner && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">
                        <Lock className="h-3 w-3" aria-hidden="true" /> Private Owner
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 font-display text-base font-bold text-foreground">
                    {t.subject}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {t.tenantName} · Room {t.roomNumber || "-"}/{t.bedNumber || "-"} ·{" "}
                    {t.category.replace(/_/g, " ")}
                  </p>
                </div>
                <StatusPill status={t.status} />
              </div>

              <p className="mt-2 text-sm text-foreground">{t.description}</p>

              {t.imageUrl && (
                <button
                  type="button"
                  onClick={() => setPreviewTicket(t)}
                  className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary-soft sm:min-h-[36px]"
                >
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Preview Photo
                </button>
              )}

              {t.history?.length > 1 && (
                <div className="mt-3 rounded-xl bg-background p-3">
                  <AppTimeline
                    ariaLabel={`History for ${t.ticketCode}`}
                    items={t.history.map((h, i) => ({
                      id: `${t._id}-${i}`,
                      title: h.action.replace(/_/g, " "),
                      time: formatDateTimeIST(h.at),
                      description: h.note,
                    }))}
                  />
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                <span className="text-[11px] text-muted-foreground">
                  {formatDateTimeIST(t.createdAt)}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {t.status !== "RESOLVED" && (
                    <Button
                      variant="success"
                      className="min-h-[44px] px-3 py-2 text-xs sm:min-h-[38px]"
                      disabled={saving}
                      onClick={() => handleQuickStatus(t, "RESOLVED")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Resolve
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    className="min-h-[44px] px-3.5 py-2 text-xs sm:min-h-[38px]"
                    onClick={() => {
                      setSelected(t);
                      setNextStatus(
                        t.status === "RESOLVED"
                          ? "RESOLVED"
                          : t.status === "IN_PROGRESS"
                            ? "IN_PROGRESS"
                            : "OPEN"
                      );
                      setReply(t.staffReply || "");
                    }}
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    Update / Reply
                  </Button>
                </div>
              </div>
            </Card>
          ))}

          <AppPagination
            page={page}
            pageCount={pageCount}
            onPageChange={setPage}
            ariaLabel="Tickets pagination"
          />
        </div>
      )}

      <BottomSheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Update ${selected.ticketCode}` : ""}
        subtitle={selected?.subject}
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <SelectField
            id="tm-status"
            name="status"
            label="Ticket Status"
            value={nextStatus}
            onValueChange={setNextStatus}
            items={[
              { value: "OPEN", label: "OPEN" },
              { value: "IN_PROGRESS", label: "IN PROGRESS" },
              { value: "RESOLVED", label: "RESOLVED" },
            ]}
          />
          <TextareaField
            id="tm-reply"
            name="staffReply"
            label="Staff Reply"
            rows={3}
            value={reply}
            onValueChange={setReply}
          />
          <Button type="submit" loading={saving} className="w-full">
            Save Update
          </Button>
        </form>
      </BottomSheet>

      <BottomSheet
        open={Boolean(previewTicket)}
        onClose={() => setPreviewTicket(null)}
        title={previewTicket ? `Photo — ${previewTicket.ticketCode}` : "Ticket Photo"}
        subtitle={previewTicket?.subject}
      >
        {previewTicket?.imageUrl && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border border-border bg-background">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewTicket.imageUrl}
                alt={`Attachment for ${previewTicket.ticketCode}`}
                className="max-h-[60vh] w-full object-contain"
              />
            </div>
            <a
              href={previewTicket.imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-primary hover:bg-primary-soft"
            >
              Open Full Size <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
