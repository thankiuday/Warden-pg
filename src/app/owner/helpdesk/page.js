"use client";

import { useCallback, useEffect, useState } from "react";
import { Megaphone, Pin, Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { TicketsManager } from "@/components/features/TicketsManager.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppTabs,
  BottomSheet,
  Button,
  Card,
  DatePickerField,
  EmptyState,
  InputField,
  RadioGroupField,
  StatusPill,
  SwitchField,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import { FabButton, SheetFooterBar } from "@/components/ui/mobile";
import { formatDateDDMMMYYYY } from "@/lib/clientFormat.js";

export default function OwnerHelpdeskPage() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState("tickets");
  const [announcements, setAnnouncements] = useState([]);
  const [annOpen, setAnnOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState("INFO");
  const [isPinned, setIsPinned] = useState(true);
  const [expiresAt, setExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);

  const loadAnnouncements = useCallback(async () => {
    try {
      const res = await apiFetch("/api/announcements");
      setAnnouncements(res.announcements || []);
    } catch {
      // Handled gracefully
    }
  }, []);

  useEffect(() => {
    loadAnnouncements();
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "notices" || tab === "tickets") setActiveTab(tab);
    }
  }, [loadAnnouncements]);

  const handlePublish = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/announcements", {
        method: "POST",
        body: {
          title: title.trim(),
          message: message.trim(),
          priority,
          isPinned,
          expiresAt: expiresAt || null,
        },
      });
      showToast("Announcement published");
      setAnnOpen(false);
      setTitle("");
      setMessage("");
      setExpiresAt("");
      await loadAnnouncements();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleNoticeActive = async (a) => {
    try {
      await apiFetch(`/api/announcements/${a._id}`, {
        method: "PATCH",
        body: { isActive: !a.isActive },
      });
      showToast(a.isActive ? "Announcement hidden" : "Announcement activated");
      await loadAnnouncements();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Helpdesk & Announcements"
          description="Includes confidential DIRECT_OWNER escalations and pinned PG notices."
          hideActionsOnMobile={activeTab !== "notices"}
          actions={
            <Button onClick={() => setAnnOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Publish Notice
            </Button>
          }
        />

        <AppTabs
          value={activeTab}
          onValueChange={(v) => v && setActiveTab(v)}
          tabs={[
            {
              value: "tickets",
              label: "Resident Tickets",
              content: <TicketsManager role="OWNER" />,
            },
            {
              value: "notices",
              label: `Announcements (${announcements.length})`,
              content:
                announcements.length === 0 ? (
                  <EmptyState
                    icon={Megaphone}
                    title="No announcements yet"
                    description="Publish a pinned notice for Wi-Fi updates, water cleaning, or house rules."
                    action={
                      <Button onClick={() => setAnnOpen(true)}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Publish Notice
                      </Button>
                    }
                  />
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {announcements.map((a) => (
                      <Card key={a._id} className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              {a.isPinned && (
                                <Pin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                              )}
                              <Megaphone className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                              <h3 className="font-display text-sm font-bold text-foreground">
                                {a.title}
                              </h3>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">{a.message}</p>
                            <p className="mt-1.5 text-[11px] text-muted-foreground">
                              Posted {formatDateDDMMMYYYY(a.createdAt)}
                              {a.expiresAt ? ` · Expires ${formatDateDDMMMYYYY(a.expiresAt)}` : ""}
                            </p>
                          </div>
                          <StatusPill status={a.priority} />
                        </div>
                        <SwitchField
                          label="Visible to Tenants"
                          checked={Boolean(a.isActive)}
                          onCheckedChange={() => toggleNoticeActive(a)}
                        />
                      </Card>
                    ))}
                  </div>
                ),
            },
          ]}
        />
      </div>

      {activeTab === "notices" && (
        <FabButton
          icon={Plus}
          label="Publish Notice"
          onClick={() => setAnnOpen(true)}
        />
      )}

      <BottomSheet
        open={annOpen}
        onClose={() => setAnnOpen(false)}
        title="Publish PG Announcement"
      >
        <form onSubmit={handlePublish} className="space-y-3.5">
          <InputField
            id="ann-title"
            name="title"
            label="Title"
            placeholder="e.g. Water Tank Cleaning Tomorrow"
            value={title}
            onValueChange={setTitle}
            required
          />
          <TextareaField
            id="ann-msg"
            name="message"
            label="Message"
            placeholder="Write the notice details for residents…"
            rows={3}
            required
            value={message}
            onValueChange={setMessage}
          />
          <RadioGroupField
            label="Priority"
            name="priority"
            value={priority}
            onValueChange={setPriority}
            options={[
              { value: "INFO", label: "INFO" },
              { value: "URGENT", label: "URGENT" },
            ]}
          />
          <DatePickerField
            id="ann-exp"
            name="expiresAt"
            label="Expiry Date (optional)"
            value={expiresAt}
            onValueChange={setExpiresAt}
          />
          <SwitchField
            label="Pin notice at the top of Tenant Home"
            checked={isPinned}
            onCheckedChange={setIsPinned}
          />
          <SheetFooterBar>
            <Button type="submit" loading={saving} className="w-full">
              Publish Announcement
            </Button>
          </SheetFooterBar>
        </form>
      </BottomSheet>

      {activeTab === "notices" && (
        <FabButton
          icon={Plus}
          label="Notice"
          onClick={() => setAnnOpen(true)}
          className="lg:hidden"
        />
      )}
    </>
  );
}
