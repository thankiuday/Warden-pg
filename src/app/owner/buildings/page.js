"use client";

import Link from "next/link";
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
  ArrowRight,
  BedDouble,
  Building2,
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
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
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
      acc.acRooms += b.stats?.acRooms || 0;
      return acc;
    },
    { rooms: 0, beds: 0, occupied: 0, vacant: 0, acRooms: 0 }
  );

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
    <>
      <div className="space-y-5">
        <PropertySwitch active="buildings" />
        <PageHeader
          title="PG Buildings & Floor Setup"
          description="Create multiple PG buildings, set up floor-wise AC / Non-AC rooms, and manage beds cleanly."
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

        {/* Portfolio Summary Strip */}
        {buildings.length > 0 && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Total Buildings</p>
              <p className="tabular-nums font-display text-2xl font-bold text-foreground">
                {buildings.length}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {totals.rooms} rooms ({totals.acRooms} AC)
              </p>
            </Card>
            <Card className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Total Beds</p>
              <p className="tabular-nums font-display text-2xl font-bold text-foreground">
                {totals.beds}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {totals.occupied} occupied
              </p>
            </Card>
            <Card className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Vacant Beds</p>
              <p className="tabular-nums font-display text-2xl font-bold text-success">
                {totals.vacant}
              </p>
              <p className="text-[11px] text-muted-foreground">Ready to assign</p>
            </Card>
            <Card className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Occupancy Rate</p>
              <p className="tabular-nums font-display text-2xl font-bold text-foreground">
                {totals.beds > 0 ? Math.round((totals.occupied / totals.beds) * 100) : 0}%
              </p>
              <p className="text-[11px] text-muted-foreground">Across all buildings</p>
            </Card>
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
            description="Start by naming your building (e.g., Sunrise Residency). Right after, you can generate floor-wise AC & Non-AC rooms and beds in seconds."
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
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {buildings.map((b) => {
              const s = b.stats || {};
              return (
                <Card key={b._id} className="flex flex-col justify-between gap-4">
                  <div className="space-y-3">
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
                        <h2 className="truncate font-display text-lg font-bold text-foreground">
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
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg px-0 text-muted-foreground shadow-none hover:bg-muted hover:text-foreground"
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

                    <AppMeter
                      label="Occupancy"
                      value={s.occupiedBeds || 0}
                      max={Math.max(1, s.totalBeds || 0)}
                      valueText={`${s.occupiedBeds || 0} / ${s.totalBeds || 0} beds`}
                    />

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-background/70 p-2.5 text-center text-xs">
                      <div>
                        <p className="tabular-nums font-bold text-foreground">{b.totalFloors}</p>
                        <p className="text-[11px] text-muted-foreground">Floors</p>
                      </div>
                      <div>
                        <p className="tabular-nums font-bold text-foreground">{s.totalRooms || 0}</p>
                        <p className="text-[11px] text-muted-foreground">Rooms</p>
                      </div>
                      <div>
                        <p className="tabular-nums font-bold text-success">{s.vacantBeds || 0}</p>
                        <p className="text-[11px] text-muted-foreground">Vacant</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-info-soft px-2 py-0.5 font-semibold text-info">
                        <Snowflake className="h-3 w-3" aria-hidden="true" />
                        {s.acRooms || 0} AC
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-muted px-2 py-0.5 font-semibold text-foreground">
                        <BedDouble className="h-3 w-3" aria-hidden="true" />
                        {s.nonAcRooms || 0} Non-AC
                      </span>
                      {(s.potentialMonthlyRentPaise || 0) > 0 && (
                        <span className="tabular-nums ml-auto font-semibold text-foreground">
                          {formatINR(s.potentialMonthlyRentPaise)}/mo
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-2 border-t border-border pt-3">
                    <Button
                      variant="secondary"
                      onClick={() => setBulkTarget(b)}
                      className="min-h-[40px] flex-1 text-xs"
                    >
                      <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Rooms
                    </Button>
                    <Link
                      href={`/owner/buildings/${b._id}`}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-sm transition hover:opacity-95"
                    >
                      Manage Floors
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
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
    </>
  );
}
