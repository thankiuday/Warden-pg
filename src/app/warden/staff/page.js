"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PhoneCall } from "lucide-react";
import { Switch } from "@/components/keyframery/switch";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { EmptyState, ErrorState } from "@/components/ui/Primitives.jsx";
import {
  FeedSkeleton,
  GroupedListSection,
  PullToRefresh,
  StaffContactRow,
  triggerHaptic,
} from "@/components/ui/mobile";

export default function WardenStaffPage() {
  const { showToast } = useToast();
  const [staff, setStaff] = useState([]);
  const [loadingStaff, setLoadingStaff] = useState(true);
  const [staffError, setStaffError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const loadStaff = useCallback(async () => {
    setLoadingStaff(true);
    setStaffError(null);
    try {
      const res = await apiFetch("/api/staff");
      setStaff(res.contacts || []);
    } catch (err) {
      setStaffError(err.message || "Could not load staff contacts.");
    } finally {
      setLoadingStaff(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const applyStatus = async (person, nextStatus, isUndo = false) => {
    const prevStatus = person.status;
    setBusyId(person._id);
    // Optimistic update for instant native feel
    setStaff((prev) =>
      prev.map((s) => (s._id === person._id ? { ...s, status: nextStatus } : s))
    );
    triggerHaptic(8);
    try {
      await apiFetch(`/api/staff/${person._id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      if (!isUndo) {
        showToast(
          `${person.name} marked ${nextStatus === "AVAILABLE" ? "Available" : "On Leave"}`,
          "success",
          {
            action: {
              label: "Undo",
              onAction: () => applyStatus({ ...person, status: nextStatus }, prevStatus, true),
            },
          }
        );
      } else {
        showToast("Availability restored", "info");
      }
    } catch (err) {
      // Revert optimistic update on failure
      setStaff((prev) =>
        prev.map((s) => (s._id === person._id ? { ...s, status: prevStatus } : s))
      );
      showToast(err.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const available = useMemo(
    () => staff.filter((s) => s.status === "AVAILABLE"),
    [staff]
  );
  const onLeave = useMemo(
    () => staff.filter((s) => s.status !== "AVAILABLE"),
    [staff]
  );

  const renderGroup = (title, list) =>
    list.length > 0 ? (
      <GroupedListSection title={`${title} (${list.length})`}>
        {list.map((c) => {
          const isAvail = c.status === "AVAILABLE";
          return (
            <StaffContactRow
              key={c._id}
              name={c.name}
              role={c.customTitle || c.role}
              dutyHours={c.callNumber}
              phone={c.callNumber}
              availability={c.status}
              trailing={
                <div className="flex items-center gap-2 pl-1">
                  <span
                    className={`hidden text-[11px] font-bold sm:inline ${
                      isAvail ? "text-success" : "text-danger"
                    }`}
                  >
                    {isAvail ? "Available" : "On Leave"}
                  </span>
                  <Switch
                    checked={isAvail}
                    disabled={busyId === c._id}
                    aria-label={`Toggle availability for ${c.name}`}
                    onCheckedChange={(checked) =>
                      applyStatus(c, checked ? "AVAILABLE" : "ON_LEAVE")
                    }
                  />
                </div>
              }
            />
          );
        })}
      </GroupedListSection>
    ) : null;

  return (
    <PullToRefresh onRefresh={loadStaff}>
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader
          title="Staff Directory & Availability"
          description="Call PG staff or toggle live Available / On Leave status for residents."
        />

        <p className="px-1 text-xs text-muted-foreground lg:hidden">
          Toggle switch to update live status shown to residents.
        </p>

        {loadingStaff ? (
          <FeedSkeleton rows={4} withChips={false} />
        ) : staffError ? (
          <ErrorState
            title="Could not load staff contacts"
            message={staffError}
            onRetry={loadStaff}
          />
        ) : staff.length === 0 ? (
          <EmptyState
            icon={PhoneCall}
            title="No staff contacts yet"
            description="The Owner can publish Warden, Cook, and Maintenance contacts in PG Settings."
          />
        ) : (
          <div className="space-y-4">
            {renderGroup("Available", available)}
            {renderGroup("On Leave", onLeave)}
          </div>
        )}
      </div>
    </PullToRefresh>
  );
}
