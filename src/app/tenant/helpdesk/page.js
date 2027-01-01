"use client";

import { useCallback, useEffect, useState } from "react";
import { Listbox, ListboxItem } from "@ui-sdk/react/listbox";
import { ArrowUpRight, LifeBuoy, Lock, Plus, RotateCcw, Sparkles } from "lucide-react";
import { useAppShell } from "@/components/layout/AppShell.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppTimeline,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FileInputField,
  InputField,
  RadioGroupField,
  SelectField,
  SkeletonCard,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import { createTicketSchema, validateSchema } from "@/lib/clientValidation.js";
import { formatDateTimeIST } from "@/lib/clientFormat.js";

const CATEGORIES = [
  { id: "MAINTENANCE", label: "Maintenance" },
  { id: "FOOD_MESS", label: "Food / Mess" },
  { id: "BILLING_QUERY", label: "Billing Query" },
  { id: "LEAVE_NOTICE", label: "Leave Notice" },
  { id: "DIRECT_OWNER", label: "Private to Owner" },
];

export default function TenantHelpdeskPage() {
  const { showToast } = useToast();
  const { features, openWardooAi } = useAppShell();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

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
    <>
      <div className="space-y-4">
        <PageHeader
          title="Helpdesk"
          description="Raise maintenance, mess, billing, leave notice, or confidential Owner tickets"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {features?.wardooAiEnabled && (
                <Button variant="secondary" onClick={openWardooAi}>
                  <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                  Ask Wardoo AI
                </Button>
              )}
              <Button onClick={() => setSheetOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Raise Complaint
              </Button>
            </div>
          }
        />

        {/* One-tap UI SDK Listbox quick categories */}
        <Listbox
          aria-label="Quick complaint categories"
          orientation="horizontal"
          onValueChange={(val) => {
            if (!val) return;
            setCategory(val);
            setSheetOpen(true);
          }}
          className="flex flex-wrap gap-2"
        >
          {CATEGORIES.map((c) => (
            <ListboxItem
              key={c.id}
              value={c.id}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground hover:border-primary/25 data-[highlighted]:border-primary data-[highlighted]:bg-primary-soft"
            >
              {c.id === "DIRECT_OWNER" && (
                <Lock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              )}
              <span>{c.label}</span>
            </ListboxItem>
          ))}
        </Listbox>

        {loading ? (
          <SkeletonCard lines={4} />
        ) : loadError ? (
          <ErrorState title="Could not load tickets" message={loadError} onRetry={loadTickets} />
        ) : tickets.length === 0 ? (
          <EmptyState
            icon={LifeBuoy}
            title="No tickets raised yet"
            description="Tap Raise Complaint or pick a quick category above."
          />
        ) : (
          <div className="space-y-3">
            {tickets.map((t) => (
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
                          <Lock className="h-3 w-3" aria-hidden="true" /> Owner Only
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-foreground">
                      {t.subject}
                    </h3>
                  </div>
                  <StatusPill status={t.status} />
                </div>

                <p className="mt-2 text-sm text-muted-foreground">{t.description}</p>

                {t.imageUrl && (
                  <a
                    href={t.imageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block text-xs font-semibold text-primary hover:underline"
                  >
                    View attached photo
                  </a>
                )}

                {t.staffReply && (
                  <div className="mt-3 rounded-xl border border-primary/15 bg-primary-soft/60 p-3 text-xs text-foreground">
                    <span className="font-semibold text-primary">Staff Reply: </span>
                    {t.staffReply}
                  </div>
                )}

                {t.history?.length > 1 && (
                  <div className="mt-3 rounded-xl bg-background p-3">
                    <AppTimeline
                      ariaLabel={`Ticket ${t.ticketCode} history`}
                      items={t.history.map((h, i) => ({
                        id: `${t._id}-h-${i}`,
                        title: h.action.replace(/_/g, " "),
                        time: formatDateTimeIST(h.at),
                        description: h.note,
                      }))}
                    />
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
                  <span>{formatDateTimeIST(t.createdAt)}</span>
                  <div className="flex gap-2">
                    {canReopen(t) && (
                      <Button
                        variant="secondary"
                        className="min-h-[44px] px-3.5 py-2 text-xs sm:min-h-[36px]"
                        onClick={() => handleAction(t._id, "REOPEN")}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Reopen (48h)
                      </Button>
                    )}
                    {!t.isPrivateToOwner && t.status !== "RESOLVED" && (
                      <Button
                        variant="secondary"
                        className="min-h-[44px] px-3.5 py-2 text-xs sm:min-h-[36px]"
                        onClick={() => setEscalateTarget(t)}
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        Escalate to Owner
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Raise Complaint"
        subtitle={
          category === "DIRECT_OWNER"
            ? "Confidential channel: strictly hidden from Warden."
            : "Tracked with unique ticket code and staff updates."
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <SelectField
            id="tkt-cat"
            name="category"
            label="Category"
            value={category}
            onValueChange={setCategory}
            items={CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
          />

          {category === "LEAVE_NOTICE" && noticePeriodDays !== null && (
            <div className="rounded-xl border border-warning/25 bg-warning-soft px-3.5 py-2.5 text-xs text-warning">
              Reminder: PG notice period is <strong>{noticePeriodDays} days</strong> before planned checkout.
            </div>
          )}

          <RadioGroupField
            label="Priority"
            name="urgency"
            value={urgency}
            onValueChange={setUrgency}
            options={[
              { value: "NORMAL", label: "Normal", description: "Standard operational SLA" },
              { value: "URGENT", label: "Urgent", description: "Water, power, or safety issue" },
            ]}
          />

          <InputField
            id="tkt-subj"
            name="subject"
            label="Subject"
            clearable
            placeholder="Brief summary (e.g. Bathroom tap leaking)"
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
            label="Optional Photo (auto-compressed)"
            accept="image/*"
            onFileChange={setImage}
          />

          <Button type="submit" loading={submitting} className="w-full">
            Submit Ticket
          </Button>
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
    </>
  );
}
