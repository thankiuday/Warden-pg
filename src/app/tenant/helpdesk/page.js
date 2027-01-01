"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  DoorOpen,
  Eye,
  LifeBuoy,
  Lock,
  Plus,
  Receipt,
  RotateCcw,
  Utensils,
  Wrench,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppTimeline,
  BottomSheet,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FileInputField,
  InputField,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import {
  FeedSkeleton,
  GroupedList,
  HorizontalChipRail,
  MediaPreviewSheet,
  PullToRefresh,
  SheetFooterBar,
  StickyBottomBar,
} from "@/components/ui/mobile";
import { createTicketSchema, validateSchema } from "@/lib/clientValidation.js";
import { formatDateTimeIST } from "@/lib/clientFormat.js";

const CATEGORIES = [
  { id: "MAINTENANCE", label: "Repair", icon: Wrench, tint: "bg-warning-soft text-warning" },
  { id: "FOOD_MESS", label: "Mess", icon: Utensils, tint: "bg-success-soft text-success" },
  { id: "BILLING_QUERY", label: "Billing", icon: Receipt, tint: "bg-info-soft text-info" },
  { id: "LEAVE_NOTICE", label: "Leave", icon: DoorOpen, tint: "bg-slate-100 text-slate-700" },
  { id: "DIRECT_OWNER", label: "Owner", icon: Lock, tint: "bg-primary-soft text-primary" },
];

export default function TenantHelpdeskPage() {
  const { showToast } = useToast();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("ACTIVE");

  const [detailTicket, setDetailTicket] = useState(null);
  const [previewPhoto, setPreviewPhoto] = useState(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [category, setCategory] = useState("MAINTENANCE");
  const [urgency, setUrgency] = useState("NORMAL");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [ticketErrors, setTicketErrors] = useState({});
  const [escalateTarget, setEscalateTarget] = useState(null);
  const [escalating, setEscalating] = useState(false);
  const [noticePeriodDays, setNoticePeriodDays] = useState(null);

  useEffect(() => {
    apiFetch("/api/settings")
      .then((res) => setNoticePeriodDays(res?.settings?.noticePeriodDays ?? null))
      .catch(() => {});
  }, []);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch("/api/tickets");
      setTickets(data.tickets || []);
    } catch (err) {
      setLoadError(err.message || "Could not load tickets.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const counts = useMemo(() => {
    const active = tickets.filter((t) => t.status !== "RESOLVED").length;
    const resolved = tickets.length - active;
    return { ACTIVE: active, RESOLVED: resolved, ALL: tickets.length };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    if (statusFilter === "ALL") return tickets;
    if (statusFilter === "ACTIVE") return tickets.filter((t) => t.status !== "RESOLVED");
    return tickets.filter((t) => t.status === "RESOLVED");
  }, [tickets, statusFilter]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const check = validateSchema(createTicketSchema, {
      category,
      urgency,
      subject: subject.trim(),
      description: description.trim(),
    });
    if (!check.valid) {
      setTicketErrors(check.errors);
      showToast(Object.values(check.errors)[0], "error");
      return;
    }
    setTicketErrors({});
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("category", category);
      fd.append("urgency", urgency);
      fd.append("subject", subject.trim());
      fd.append("description", description.trim());
      if (image) fd.append("image", image);

      await apiFetch("/api/tickets", { method: "POST", body: fd });
      showToast(
        category === "DIRECT_OWNER"
          ? "Confidential ticket sent directly to Owner."
          : "Complaint raised successfully."
      );
      setSheetOpen(false);
      setSubject("");
      setDescription("");
      setImage(null);
      await loadTickets();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (ticketId, action) => {
    try {
      await apiFetch(`/api/tickets/${ticketId}`, {
        method: "PATCH",
        body: { action },
      });
      showToast(action === "REOPEN" ? "Ticket reopened" : "Escalated privately to Owner");
      setDetailTicket(null);
      await loadTickets();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const canReopen = (t) =>
    t.status === "RESOLVED" &&
    t.resolvedAt &&
    Date.now() - new Date(t.resolvedAt).getTime() <= 48 * 60 * 60 * 1000;

  return (
    <PullToRefresh onRefresh={loadTickets}>
      <div className="space-y-4 pb-16 lg:pb-0">
        <PageHeader
          title="Helpdesk"
          description="Raise maintenance, mess, billing, leave notice, or confidential Owner tickets"
          hideActionsOnMobile
          actions={
            <Button onClick={() => setSheetOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Raise Complaint
            </Button>
          }
        />

        {/* Quick Category Icon Rail (Swiggy Help style) */}
        <section aria-label="Raise ticket by category" className="space-y-2">
          <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Need help with?
          </p>
          <div className="no-scrollbar -mx-3 flex snap-x gap-2.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
            {CATEGORIES.map((c) => {
              const Icon = c.icon;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCategory(c.id);
                    setSheetOpen(true);
                  }}
                  className="tap-press flex min-w-[68px] shrink-0 snap-start flex-col items-center gap-1.5 rounded-2xl border border-border/80 bg-surface px-2.5 py-2.5 shadow-card"
                >
                  <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${c.tint}`}>
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <span className="text-[11px] font-semibold text-foreground">{c.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Sticky Status Pills */}
        <HorizontalChipRail
          sticky
          ariaLabel="Filter tickets"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "ACTIVE", label: "Active", count: counts.ACTIVE, urgent: true },
            { value: "RESOLVED", label: "Resolved", count: counts.RESOLVED },
            { value: "ALL", label: "All", count: counts.ALL },
          ]}
        />

        {loading ? (
          <FeedSkeleton rows={4} withChips={false} />
        ) : loadError ? (
          <ErrorState title="Could not load tickets" message={loadError} onRetry={loadTickets} />
        ) : filteredTickets.length === 0 ? (
          <EmptyState
            icon={LifeBuoy}
            title="No tickets here"
            description="Tap a category above to raise a complaint anytime."
          />
        ) : (
          <GroupedList>
            {filteredTickets.map((t) => (
              <button
                key={t._id}
                type="button"
                onClick={() => setDetailTicket(t)}
                className={`flex min-h-[72px] w-full items-start gap-3 p-3.5 text-left transition hover:bg-muted/40 active:bg-muted/70 sm:p-4 ${
                  t.urgency === "URGENT" && t.status !== "RESOLVED" ? "border-l-4 border-l-danger" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="tabular-nums text-[11px] font-bold text-muted-foreground">
                        {t.ticketCode}
                      </span>
                      {t.isPrivateToOwner && (
                        <span className="inline-flex h-5 items-center gap-0.5 rounded-full bg-primary-soft px-2 text-[10px] font-bold text-primary">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" /> Owner
                        </span>
                      )}
                    </div>
                    <StatusPill status={t.status} className="h-5 shrink-0 px-2 text-[10px]" />
                  </div>
                  <p className="mt-1 truncate font-display text-sm font-bold text-foreground">
                    {t.subject}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                    {t.staffReply ? `Reply: ${t.staffReply}` : t.description}
                  </p>
                </div>
                {t.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={t.imageUrl}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded-xl border border-border object-cover"
                  />
                )}
              </button>
            ))}
          </GroupedList>
        )}
      </div>

      {/* Sticky Bottom CTA on Mobile */}
      <StickyBottomBar>
        <Button
          onClick={() => setSheetOpen(true)}
          className="h-12 w-full rounded-2xl text-sm font-bold shadow-sm"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Raise a Complaint
        </Button>
      </StickyBottomBar>

      {/* Ticket Detail Sheet */}
      <BottomSheet
        open={Boolean(detailTicket)}
        onClose={() => setDetailTicket(null)}
        title={detailTicket?.subject || "Ticket"}
        subtitle={detailTicket ? `${detailTicket.ticketCode} · ${detailTicket.category.replace(/_/g, " ")}` : ""}
      >
        {detailTicket && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={detailTicket.status} />
              <StatusPill status={detailTicket.urgency} />
              {detailTicket.isPrivateToOwner && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Owner Only
                </span>
              )}
            </div>

            <div className="rounded-2xl bg-background p-3.5 text-sm leading-relaxed text-foreground">
              {detailTicket.description}
              <p className="mt-2 text-[11px] text-muted-foreground">
                {formatDateTimeIST(detailTicket.createdAt)}
              </p>
            </div>

            {detailTicket.staffReply && (
              <div className="rounded-2xl border border-primary/20 bg-primary-soft/60 p-3.5 text-xs text-foreground">
                <span className="font-bold text-primary">Staff Reply: </span>
                {detailTicket.staffReply}
              </div>
            )}

            {detailTicket.imageUrl && (
              <button
                type="button"
                onClick={() =>
                  setPreviewPhoto({
                    src: detailTicket.imageUrl,
                    title: detailTicket.ticketCode,
                    subtitle: detailTicket.subject,
                  })
                }
                className="tap-press flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface py-2.5 text-xs font-bold text-primary"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                View Attached Photo
              </button>
            )}

            {detailTicket.history?.length > 1 && (
              <div className="rounded-2xl border border-border/80 bg-surface p-3.5">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Updates
                </p>
                <AppTimeline
                  ariaLabel={`Ticket ${detailTicket.ticketCode} history`}
                  items={detailTicket.history.map((h, i) => ({
                    id: `${detailTicket._id}-h-${i}`,
                    title: h.action.replace(/_/g, " "),
                    time: formatDateTimeIST(h.at),
                    description: h.note,
                  }))}
                />
              </div>
            )}

            {(canReopen(detailTicket) || (!detailTicket.isPrivateToOwner && detailTicket.status !== "RESOLVED")) && (
              <SheetFooterBar>
                {canReopen(detailTicket) && (
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={() => handleAction(detailTicket._id, "REOPEN")}
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Reopen (48h)
                  </Button>
                )}
                {!detailTicket.isPrivateToOwner && detailTicket.status !== "RESOLVED" && (
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={() => {
                      const target = detailTicket;
                      setDetailTicket(null);
                      setEscalateTarget(target);
                    }}
                  >
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    Escalate to Owner
                  </Button>
                )}
              </SheetFooterBar>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Raise Complaint Sheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Raise Complaint"
        subtitle={
          category === "DIRECT_OWNER"
            ? "Confidential: strictly hidden from Warden."
            : "Tracked with unique ticket code and live updates."
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold text-foreground">Category</span>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map((c) => {
                const Icon = c.icon;
                const active = category === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`tap-press flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border p-2 text-[11px] font-semibold ${
                      active
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface text-foreground/80"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{c.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {category === "LEAVE_NOTICE" && noticePeriodDays !== null && (
            <div className="rounded-xl border border-warning/25 bg-warning-soft px-3.5 py-2.5 text-xs text-warning">
              Reminder: PG notice period is <strong>{noticePeriodDays} days</strong> before checkout.
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border/70 bg-muted/70 p-1">
            {[
              { value: "NORMAL", label: "Normal" },
              { value: "URGENT", label: "Urgent (Safety/Power)" },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setUrgency(opt.value)}
                className={`tap-press min-h-[40px] rounded-xl px-2 text-xs font-bold transition ${
                  urgency === opt.value
                    ? opt.value === "URGENT"
                      ? "bg-danger text-white shadow-sm"
                      : "bg-surface text-foreground shadow-sm"
                    : "text-muted-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <InputField
            id="tkt-subj"
            name="subject"
            label="Subject"
            clearable
            placeholder="e.g. Bathroom tap leaking"
            value={subject}
            error={ticketErrors.subject}
            onValueChange={(v) => {
              setTicketErrors((prev) => ({ ...prev, subject: undefined }));
              setSubject(v);
            }}
            required
          />

          <TextareaField
            id="tkt-desc"
            name="description"
            label="Description"
            rows={3}
            required
            value={description}
            error={ticketErrors.description}
            onValueChange={(v) => {
              setTicketErrors((prev) => ({ ...prev, description: undefined }));
              setDescription(v);
            }}
            placeholder="Provide details so staff can resolve it quickly..."
          />

          <FileInputField
            id="tkt-img"
            name="image"
            label="Photo (optional)"
            accept="image/*"
            onFileChange={setImage}
          />

          <SheetFooterBar>
            <Button type="submit" loading={submitting} className="w-full">
              Submit Ticket
            </Button>
          </SheetFooterBar>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(escalateTarget)}
        onClose={() => setEscalateTarget(null)}
        title="Escalate Confidentially to Owner?"
        message={`Ticket ${escalateTarget?.ticketCode || ""} will be marked URGENT and visible exclusively to the Property Owner.`}
        confirmLabel="Escalate to Owner"
        variant="primary"
        loading={escalating}
        onConfirm={async () => {
          if (!escalateTarget) return;
          setEscalating(true);
          try {
            await handleAction(escalateTarget._id, "ESCALATE_TO_OWNER");
            setEscalateTarget(null);
          } finally {
            setEscalating(false);
          }
        }}
      />

      <MediaPreviewSheet
        open={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        src={previewPhoto?.src}
        title={previewPhoto?.title}
        subtitle={previewPhoto?.subtitle}
      />
    </PullToRefresh>
  );
}
