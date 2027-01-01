"use client";

import { useCallback, useEffect, useState } from "react";
import { PhoneCall } from "lucide-react";
import { OccupancyManager } from "@/components/features/OccupancyManager.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { Card, ConfirmDialog, EmptyState, ErrorState, SkeletonCard, StatusPill } from "@/components/ui/Primitives.jsx";

export default function WardenRoomsPage() {
  const { showToast } = useToast();
  const [staff, setStaff] = useState([]);
  const [loadingStaff, setLoadingStaff] = useState(true);
  const [staffError, setStaffError] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const loadStaff = useCallback(() => {
    setLoadingStaff(true);
    setStaffError(null);
    apiFetch("/api/staff")
      .then((res) => setStaff(res.contacts || []))
      .catch((err) => setStaffError(err.message || "Could not load staff contacts."))
      .finally(() => setLoadingStaff(false));
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const confirmToggleStatus = async () => {
    if (!toggleTarget) return;
    const next = toggleTarget.status === "AVAILABLE" ? "ON_LEAVE" : "AVAILABLE";
    setToggling(true);
    try {
      await apiFetch(`/api/staff/${toggleTarget._id}`, {
        method: "PATCH",
        body: { status: next },
      });
      showToast(`${toggleTarget.name} marked ${next.replace(/_/g, " ")}`);
      setToggleTarget(null);
      loadStaff();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-6">
      <OccupancyManager role="WARDEN" />

      <section className="space-y-2.5">
        <h2 className="font-display text-base font-bold text-foreground">
          Staff Directory &amp; Availability
        </h2>
        {loadingStaff ? (
          <SkeletonCard lines={2} />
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
          <div className="grid gap-3 sm:grid-cols-2">
            {staff.map((c) => (
              <Card key={c._id} className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-foreground">{c.name}</p>
                    <StatusPill status={c.status} />
                  </div>
                  <p className="tabular-nums text-xs text-muted-foreground">
                    {c.customTitle || c.role} · {c.callNumber}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {c.callNumber && (
                    <a
                      href={`tel:${c.callNumber}`}
                      aria-label={`Call ${c.name}`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-foreground transition hover:bg-muted"
                    >
                      <PhoneCall className="h-4 w-4" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    aria-label={`Mark ${c.name} as ${c.status === "AVAILABLE" ? "on leave" : "available"}`}
                    onClick={() => setToggleTarget(c)}
                    className="inline-flex min-h-[44px] items-center rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-foreground transition hover:bg-muted"
                  >
                    {c.status === "AVAILABLE" ? "Mark On Leave" : "Mark Available"}
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        title={`Update Availability for ${toggleTarget?.name || ""}?`}
        message={
          toggleTarget
            ? `Switch ${toggleTarget.name} from ${toggleTarget.status.replace(/_/g, " ")} to ${
                toggleTarget.status === "AVAILABLE" ? "ON LEAVE" : "AVAILABLE"
              }? Tenants will see this status immediately.`
            : ""
        }
        confirmLabel={toggleTarget?.status === "AVAILABLE" ? "Mark On Leave" : "Mark Available"}
        variant="primary"
        loading={toggling}
        onConfirm={confirmToggleStatus}
      />
    </div>
  );
}
