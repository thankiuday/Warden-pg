"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/keyframery/badge";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuItemIcon,
  MenuTrigger,
} from "@/components/keyframery/menu";
import {
  Building2,
  ChevronRight,
  Layers,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Snowflake,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { PropertySwitch } from "@/components/layout/PropertySwitch.jsx";
import { BuildingFormSheet } from "@/components/features/BuildingFormSheet.jsx";
import { BulkRoomsSheet } from "@/components/features/BulkRoomsSheet.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppMeter,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import { FabButton, PullToRefresh } from "@/components/ui/mobile";
import { formatINR } from "@/lib/clientFormat.js";

const GENDER_LABEL = {
  BOYS: "Boys PG",
  GIRLS: "Girls PG",
  CO_LIVING: "Co-Living",
};

export default function OwnerBuildingsPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [buildings, setBuildings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [bulkTarget, setBulkTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadBuildings = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await apiFetch("/api/buildings");
      setBuildings(res.buildings || []);
    } catch (err) {
      setLoadError(err.message || "Could not load PG buildings.");
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadBuildings();
  }, [loadBuildings]);

  const totals = buildings.reduce(
    (acc, b) => {
      acc.rooms += b.stats?.totalRooms || 0;
      acc.beds += b.stats?.totalBeds || 0;
      acc.occupied += b.stats?.occupiedBeds || 0;
      acc.vacant += b.stats?.vacantBeds || 0;
      return acc;
    },
    { rooms: 0, beds: 0, occupied: 0, vacant: 0 }
  );
  const occPct = totals.beds > 0 ? Math.round((totals.occupied / totals.beds) * 100) : 0;

  const handleDelete = async () => {
    if (!deleteTarget?._id) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/buildings/${deleteTarget._id}`, { method: "DELETE" });
      showToast(`Building "${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      await loadBuildings();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <PullToRefresh onRefresh={loadBuildings}>
      <div className="space-y-4 pb-16 lg:pb-0">
        <PropertySwitch active="buildings" />
        <PageHeader
          title="PG Buildings & Floor Setup"
          description="Create multiple PG buildings, set up floor-wise AC / Non-AC rooms, and manage beds cleanly."
          hideActionsOnMobile
          actions={
            <Button
              onClick={() => {
                setEditTarget(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Building
            </Button>
          }
        />

        {/* Slim Portfolio Summary Strip (replaces 4 tall KPI cards) */}
        {buildings.length > 0 && (
          <div className="grid grid-cols-4 divide-x divide-border/70 rounded-2xl border border-border/80 bg-surface py-3 text-center shadow-card">
            <div className="px-1.5">
              <p className="tabular-nums font-display text-lg font-bold text-foreground">
                {buildings.length}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Bldgs
              </p>
            </div>
            <div className="px-1.5">
              <p className="tabular-nums font-display text-lg font-bold text-foreground">
                {totals.beds}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Beds
              </p>
            </div>
            <div className="px-1.5">
              <p className="tabular-nums font-display text-lg font-bold text-success">
                {totals.vacant}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Vacant
              </p>
            </div>
            <div className="px-1.5">
              <p className="tabular-nums font-display text-lg font-bold text-primary">
                {occPct}%
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Occ
              </p>
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </div>
        ) : loadError ? (
          <ErrorState
            title="Could not load buildings"
            message={loadError}
            onRetry={loadBuildings}
          />
        ) : buildings.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Create your first PG building"
            description="Name your building first, then generate floor-wise AC & Non-AC rooms and beds in seconds."
            action={
              <Button
                onClick={() => {
                  setEditTarget(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create First Building
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {buildings.map((b) => {
              const s = b.stats || {};
              return (
                <div
                  key={b._id}
                  onClick={() => router.push(`/owner/buildings/${b._id}`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      router.push(`/owner/buildings/${b._id}`);
                    }
                  }}
                  className="tap-press flex cursor-pointer flex-col gap-3 rounded-2xl border border-border/80 bg-surface p-4 shadow-card transition hover:border-primary/40 hover:shadow-elevated"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary" className="font-mono text-[10px] font-bold">
                          {b.code}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {GENDER_LABEL[b.genderPolicy] || "Co-Living"}
                        </Badge>
                        {b.status !== "ACTIVE" && <StatusPill status={b.status} />}
                      </div>
                      <h2 className="truncate font-display text-base font-bold text-foreground sm:text-lg">
                        {b.name}
                      </h2>
                      {(b.address || b.city) && (
                        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {[b.address, b.city].filter(Boolean).join(", ")}
                          </span>
                        </p>
                      )}
                    </div>

                    <div onClick={(e) => e.stopPropagation()}>
                      <Menu
                        onAction={(act) => {
                          if (act === "edit") {
                            setEditTarget(b);
                            setFormOpen(true);
                          } else if (act === "bulk") {
                            setBulkTarget(b);
                          } else if (act === "delete") {
                            setDeleteTarget(b);
                          }
                        }}
                      >
                        <MenuTrigger
                          aria-label={`Actions for ${b.name}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl px-0 text-muted-foreground shadow-none hover:bg-muted hover:text-foreground"
                        >
                          <MoreVertical className="h-4 w-4" aria-hidden="true" />
                        </MenuTrigger>
                        <MenuContent>
                          <MenuItem value="edit">
                            <MenuItemIcon>
                              <Pencil aria-hidden="true" />
                            </MenuItemIcon>
                            Edit Building
                          </MenuItem>
                          <MenuItem value="bulk">
                            <MenuItemIcon>
                              <Layers aria-hidden="true" />
                            </MenuItemIcon>
                            Bulk Add Rooms
                          </MenuItem>
                          <MenuItem value="delete" destructive>
                            <MenuItemIcon>
                              <Trash2 aria-hidden="true" />
                            </MenuItemIcon>
                            Delete Building
                          </MenuItem>
                        </MenuContent>
                      </Menu>
                    </div>
                  </div>

                  <AppMeter
                    label="Occupancy"
                    value={s.occupiedBeds || 0}
                    max={Math.max(1, s.totalBeds || 0)}
                    valueText={`${s.occupiedBeds || 0} / ${s.totalBeds || 0}`}
                  />

                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums">
                        {b.totalFloors} Fl · {s.totalRooms || 0} Rm
                      </span>
                      <span className="tabular-nums font-bold text-success">
                        {s.vacantBeds || 0} vacant
                      </span>
                      {(s.acRooms || 0) > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-info font-semibold">
                          <Snowflake className="h-3 w-3" aria-hidden="true" />
                          {s.acRooms}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-0.5 font-bold text-primary">
                      {(s.potentialMonthlyRentPaise || 0) > 0
                        ? formatINR(s.potentialMonthlyRentPaise)
                        : "Open"}
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <FabButton
          icon={Plus}
          label="Building"
          onClick={() => {
            setEditTarget(null);
            setFormOpen(true);
          }}
          className="lg:hidden"
        />
      </div>

      <BuildingFormSheet
        open={formOpen}
        building={editTarget}
        onClose={() => {
          setFormOpen(false);
          setEditTarget(null);
        }}
        onSaved={(saved, isNew) => {
          if (isNew && saved?._id) {
            router.push(`/owner/buildings/${saved._id}`);
          } else {
            loadBuildings();
          }
        }}
      />

      <BulkRoomsSheet
        open={Boolean(bulkTarget)}
        building={bulkTarget}
        onClose={() => setBulkTarget(null)}
        onCreated={loadBuildings}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        variant="danger"
        confirmLabel="Delete Building"
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : "Delete Building"}
        message={
          deleteTarget
            ? `This permanently deletes "${deleteTarget.name}" and its vacant rooms/beds. Deletion is blocked if any bed is currently occupied or reserved.`
            : ""
        }
      />
    </PullToRefresh>
  );
}
