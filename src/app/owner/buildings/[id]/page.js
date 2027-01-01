"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Toolbar } from "@ui-sdk/react/toolbar";
import { Badge } from "@/components/keyframery/badge";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuItemIcon,
  MenuTrigger,
} from "@/components/keyframery/menu";
import {
  ArrowLeft,
  BedDouble,
  Layers,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Snowflake,
  Trash2,
  UserPlus,
  Wrench,
} from "lucide-react";
import { useAppShell } from "@/components/layout/AppShell.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { BuildingFormSheet } from "@/components/features/BuildingFormSheet.jsx";
import { BulkRoomsSheet } from "@/components/features/BulkRoomsSheet.jsx";
import { OnboardingStepperForm } from "@/components/features/OnboardingStepperForm.jsx";
import { SoftDeleteAccountSheet } from "@/components/features/SoftDeleteAccountSheet.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppMeter,
  AppSegmentedControl,
  AppTabs,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  InputField,
  NumberField,
  SelectField,
  SkeletonCard,
  StatusPill,
  SwitchField,
} from "@/components/ui/Primitives.jsx";
import { formatFloorLabel, formatINR } from "@/lib/clientFormat.js";

const BED_CHIP_CLASS = {
  VACANT: "border-success/25 bg-success-soft/70 text-success hover:bg-success-soft",
  OCCUPIED: "border-primary/25 bg-primary-soft/70 text-foreground hover:bg-primary-soft",
  RESERVED: "border-warning/25 bg-warning-soft/70 text-warning hover:bg-warning-soft",
  MAINTENANCE: "border-border bg-muted text-muted-foreground",
};

export default function BuildingDetailPage() {
  const params = useParams();
  const buildingId = params?.id;
  const { showToast } = useToast();
  const { setDynamicTitle } = useAppShell();

  const [building, setBuilding] = useState(null);
  const [floors, setFloors] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const [activeFloor, setActiveFloor] = useState("0");
  const [roomFilter, setRoomFilter] = useState("ALL"); // ALL | AC | NON_AC | VACANT

  // Sheets
  const [editBuildingOpen, setEditBuildingOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  // Add Single Room
  const [addRoomOpen, setAddRoomOpen] = useState(false);
  const [rNumber, setRNumber] = useState("");
  const [rFloor, setRFloor] = useState("0");
  const [rSharing, setRSharing] = useState("DOUBLE");
  const [rType, setRType] = useState("NON_AC");
  const [rRent, setRRent] = useState("0");
  const [rBath, setRBath] = useState(true);
  const [rBalcony, setRBalcony] = useState(false);

  // Edit Room
  const [editRoomTarget, setEditRoomTarget] = useState(null);
  const [erNumber, setErNumber] = useState("");
  const [erSharing, setErSharing] = useState("DOUBLE");
  const [erType, setErType] = useState("NON_AC");
  const [erRent, setErRent] = useState("");
  const [erApplyTenants, setErApplyTenants] = useState(false);
  const [erBath, setErBath] = useState(true);
  const [erBalcony, setErBalcony] = useState(false);

  // Add Bed to Room
  const [addBedRoom, setAddBedRoom] = useState(null);
  const [newBedLabel, setNewBedLabel] = useState("");
  const [newBedRentOverride, setNewBedRentOverride] = useState("");

  // Manage / Delete Beds inside a Room
  const [manageBedsRoom, setManageBedsRoom] = useState(null);
  const [deleteBedTarget, setDeleteBedTarget] = useState(null);

  // Occupied Bed / Tenant actions
  const [occupiedBedTarget, setOccupiedBedTarget] = useState(null);
  const [deleteTenantTarget, setDeleteTenantTarget] = useState(null);

  // Onboard directly on vacant bed
  const [onboardBed, setOnboardBed] = useState(null);

  // Delete Room confirm
  const [deleteRoomTarget, setDeleteRoomTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const loadDetail = useCallback(async () => {
    if (!buildingId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch(`/api/buildings/${buildingId}`);
      setBuilding(res.building);
      if (res.building?.name) setDynamicTitle(res.building.name);
      setFloors(res.floors || []);
      setStats(res.stats || null);
      setActiveFloor((prev) => {
        if (res.floors?.length && !res.floors.some((f) => String(f.floor) === prev)) {
          return String(res.floors[0].floor);
        }
        return prev;
      });
    } catch (err) {
      setLoadError(err.message || "Could not load building details.");
    } finally {
      setLoading(false);
    }
  }, [buildingId, setDynamicTitle]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const floorOptions = useMemo(
    () =>
      floors.map((f) => ({
        value: String(f.floor),
        label: f.label,
      })),
    [floors]
  );

  const openEditRoom = (room) => {
    setEditRoomTarget(room);
    setErNumber(room.roomNumber);
    setErSharing(room.sharingType);
    setErType(room.roomType);
    setErRent(String((room.baseRent || 0) / 100));
    setErApplyTenants(false);
    setErBath(room.attachedBathroom !== false);
    setErBalcony(Boolean(room.hasBalcony));
  };

  const handleAddRoom = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch(`/api/buildings/${buildingId}/rooms`, {
        method: "POST",
        body: {
          floor: Number(rFloor),
          roomNumber: rNumber.trim(),
          sharingType: rSharing,
          roomType: rType,
          baseRentRupees: Number(rRent || 0),
          attachedBathroom: rBath,
          hasBalcony: rBalcony,
        },
      });
      showToast(`Room ${res.room.roomNumber} created with ${res.beds.length} beds`);
      setAddRoomOpen(false);
      setRNumber("");
      setActiveFloor(String(rFloor));
      await loadDetail();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleEditRoom = async (e) => {
    e.preventDefault();
    if (!editRoomTarget?._id) return;
    setBusy(true);
    try {
      await apiFetch(`/api/rooms/entity/${editRoomTarget._id}`, {
        method: "PATCH",
        body: {
          roomNumber: erNumber.trim(),
          sharingType: erSharing,
          roomType: erType,
          baseRentRupees: Number(erRent || 0),
          applyRentToCurrentTenants: erApplyTenants,
          attachedBathroom: erBath,
          hasBalcony: erBalcony,
        },
      });
      showToast(`Room ${erNumber.trim()} updated`);
      setEditRoomTarget(null);
      await loadDetail();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRoomMaintenance = async (room) => {
    try {
      const nextStatus = room.status === "MAINTENANCE" ? "ACTIVE" : "MAINTENANCE";
      await apiFetch(`/api/rooms/entity/${room._id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      showToast(`Room ${room.roomNumber} marked ${nextStatus}`);
      await loadDetail();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleAddBed = async (e) => {
    e.preventDefault();
    if (!addBedRoom?._id) return;
    setBusy(true);
    try {
      await apiFetch(`/api/rooms/entity/${addBedRoom._id}/beds`, {
        method: "POST",
        body: {
          bedNumber: newBedLabel.trim().toUpperCase(),
          baseRentRupees: newBedRentOverride === "" ? undefined : Number(newBedRentOverride),
        },
      });
      showToast(`Bed added to Room ${addBedRoom.roomNumber}`);
      setAddBedRoom(null);
      setNewBedLabel("");
      setNewBedRentOverride("");
      await loadDetail();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!deleteRoomTarget?._id) return;
    setBusy(true);
    try {
      await apiFetch(`/api/rooms/entity/${deleteRoomTarget._id}`, { method: "DELETE" });
      showToast(`Room ${deleteRoomTarget.roomNumber} deleted`);
      setDeleteRoomTarget(null);
      await loadDetail();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBed = async () => {
    if (!deleteBedTarget?._id) return;
    setBusy(true);
    try {
      if (deleteBedTarget.roomId) {
        await apiFetch(
          `/api/rooms/entity/${deleteBedTarget.roomId}/beds?bedId=${deleteBedTarget._id}`,
          { method: "DELETE" }
        );
      } else {
        await apiFetch(`/api/rooms/${deleteBedTarget._id}`, { method: "DELETE" });
      }
      showToast(`Bed ${deleteBedTarget.bedNumber} deleted from Room ${deleteBedTarget.roomNumber}`);
      setDeleteBedTarget(null);
      setManageBedsRoom(null);
      await loadDetail();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleOnboardSubmit = async (payload) => {
    setBusy(true);
    try {
      await apiFetch("/api/tenants", { method: "POST", body: payload });
      showToast("Tenant onboarded successfully!");
      setOnboardBed(null);
      await loadDetail();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const filterRooms = (rooms = []) =>
    rooms.filter((r) => {
      if (roomFilter === "AC") return r.roomType === "AC";
      if (roomFilter === "NON_AC") return r.roomType === "NON_AC";
      if (roomFilter === "VACANT") return (r.bedStats?.vacant || 0) > 0;
      return true;
    });

  return (
    <>
      <div className="space-y-5">
        <Link
          href="/owner/buildings"
          className="hidden items-center gap-1.5 text-xs font-semibold text-muted-foreground transition hover:text-foreground lg:inline-flex"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to All Buildings
        </Link>

        {loading ? (
          <SkeletonCard lines={6} />
        ) : loadError || !building ? (
          <ErrorState
            title="Could not load building"
            message={loadError || "This building could not be found."}
            onRetry={loadDetail}
          />
        ) : (
          <>
            <PageHeader
              title={building.name}
              badge={
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary" className="font-mono text-[10px] font-bold">
                    {building.code}
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {building.genderPolicy?.replace(/_/g, "-")}
                  </Badge>
                </div>
              }
              description={
                [building.address, building.city, building.landmark]
                  .filter(Boolean)
                  .join(" · ") || "Configure floor-wise AC / Non-AC rooms and beds."
              }
              actions={
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <Button variant="secondary" onClick={() => setEditBuildingOpen(true)} className="px-3 text-xs sm:px-4 sm:text-sm">
                    <Pencil className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button variant="secondary" onClick={() => setBulkOpen(true)} className="flex-1 px-3 text-xs sm:flex-initial sm:px-4 sm:text-sm">
                    <Layers className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                    Bulk Add
                  </Button>
                  <Button
                    onClick={() => {
                      setRFloor(activeFloor);
                      setAddRoomOpen(true);
                    }}
                    className="flex-1 px-3 text-xs sm:flex-initial sm:px-4 sm:text-sm"
                  >
                    <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                    Add Room
                  </Button>
                </div>
              }
            />

            {/* Compact Building KPI Strip */}
            {stats && (
              <div className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-card">
                <div className="p-3.5">
                  <AppMeter
                    label={`${building.name} · Occupancy`}
                    value={stats.occupiedBeds}
                    max={Math.max(1, stats.totalBeds)}
                    valueText={`${stats.occupiedBeds} / ${stats.totalBeds} beds`}
                  />
                </div>
                <div className="grid grid-cols-3 divide-x divide-border/70 border-t border-border/70 bg-background/60 py-2.5 text-center text-xs">
                  <div className="px-1.5">
                    <p className="tabular-nums font-display text-sm font-bold text-foreground">
                      {stats.totalRooms}
                    </p>
                    <p className="text-[10px] font-medium text-muted-foreground">
                      {stats.acRooms} AC · {stats.nonAcRooms} Non-AC
                    </p>
                  </div>
                  <div className="px-1.5">
                    <p className="tabular-nums font-display text-sm font-bold text-success">
                      {stats.vacantBeds}
                    </p>
                    <p className="text-[10px] font-medium text-muted-foreground">Vacant</p>
                  </div>
                  <div className="px-1.5">
                    <p className="tabular-nums font-display text-sm font-bold text-foreground">
                      {formatINR(stats.potentialMonthlyRentPaise)}
                    </p>
                    <p className="text-[10px] font-medium text-muted-foreground">Potential/mo</p>
                  </div>
                </div>
              </div>
            )}

            {/* Filter Toolbar */}
            <Toolbar aria-label="Filter rooms" className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
              <AppSegmentedControl
                ariaLabel="Filter rooms by cooling or vacancy"
                value={roomFilter}
                onValueChange={(v) => setRoomFilter(v || "ALL")}
                options={[
                  { value: "ALL", label: "All Rooms" },
                  { value: "AC", label: "AC Only" },
                  { value: "NON_AC", label: "Non-AC" },
                  { value: "VACANT", label: "Has Vacant Bed" },
                ]}
              />
              {building.address && (
                <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {building.city || building.address}
                </span>
              )}
            </Toolbar>

            {/* Floor-wise Tabs */}
            <AppTabs
              value={activeFloor}
              onValueChange={(val) => val && setActiveFloor(val)}
              tabs={floors.map((fg) => {
                const visibleRooms = filterRooms(fg.rooms);
                return {
                  value: String(fg.floor),
                  label: `${fg.label} (${fg.stats.totalRooms})`,
                  content: (
                    <div className="space-y-4 pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                          <span className="font-semibold text-foreground">{fg.label}</span>
                          <span className="tabular-nums">{fg.stats.totalRooms} rooms</span>
                          <span className="tabular-nums">{fg.stats.acRooms} AC · {fg.stats.nonAcRooms} Non-AC</span>
                          <span className="tabular-nums font-semibold text-success">
                            {fg.stats.vacantBeds} vacant
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveFloor(String(fg.floor));
                            setBulkOpen(true);
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                          Generate rooms on {fg.label}
                        </button>
                      </div>

                      {visibleRooms.length === 0 ? (
                        <EmptyState
                          icon={BedDouble}
                          title={
                            fg.rooms.length === 0
                              ? `No rooms on ${fg.label} yet`
                              : "No rooms match the selected filter"
                          }
                          description={
                            fg.rooms.length === 0
                              ? "Use Bulk Generate to add multiple rooms and beds in one click, or add a single custom room."
                              : "Switch back to All Rooms to view everything on this floor."
                          }
                          action={
                            fg.rooms.length === 0 ? (
                              <Button onClick={() => setBulkOpen(true)}>
                                <Layers className="h-4 w-4" aria-hidden="true" />
                                Bulk Generate on {fg.label}
                              </Button>
                            ) : null
                          }
                        />
                      ) : (
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                          {visibleRooms.map((room) => (
                            <Card key={room._id} className="space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <h3 className="font-display text-base font-bold text-foreground">
                                      Room {room.roomNumber}
                                    </h3>
                                    {room.roomType === "AC" ? (
                                      <Badge variant="secondary" className="bg-info-soft text-[10px] font-bold text-info">
                                        <Snowflake className="mr-0.5 h-3 w-3" aria-hidden="true" />
                                        AC
                                      </Badge>
                                    ) : (
                                      <Badge variant="secondary" className="text-[10px]">
                                        Non-AC
                                      </Badge>
                                    )}
                                    <Badge variant="secondary" className="text-[10px]">
                                      {room.sharingType}
                                    </Badge>
                                    {room.status !== "ACTIVE" && <StatusPill status={room.status} />}
                                  </div>
                                  <p className="tabular-nums text-xs text-muted-foreground">
                                    <strong>{formatINR(room.baseRent)}</strong>/bed · {room.bedStats.occupied}/
                                    {room.bedStats.total} occupied
                                    {room.attachedBathroom ? " · Bath" : ""}
                                    {room.hasBalcony ? " · Balcony" : ""}
                                  </p>
                                </div>

                                <Menu
                                  onAction={(act) => {
                                    if (act === "edit") openEditRoom(room);
                                    else if (act === "manageBeds") setManageBedsRoom(room);
                                    else if (act === "addBed") {
                                      setAddBedRoom(room);
                                      setNewBedLabel("");
                                      setNewBedRentOverride("");
                                    } else if (act === "maintenance") {
                                      handleToggleRoomMaintenance(room);
                                    } else if (act === "delete") {
                                      setDeleteRoomTarget(room);
                                    }
                                  }}
                                >
                                  <MenuTrigger
                                    aria-label={`Actions for Room ${room.roomNumber}`}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg px-0 text-muted-foreground shadow-none hover:bg-muted hover:text-foreground"
                                  >
                                    <MoreVertical className="h-4 w-4" aria-hidden="true" />
                                  </MenuTrigger>
                                  <MenuContent>
                                    <MenuItem value="edit">
                                      <MenuItemIcon>
                                        <Pencil aria-hidden="true" />
                                      </MenuItemIcon>
                                      Edit Room (AC / Rent)
                                    </MenuItem>
                                    <MenuItem value="addBed">
                                      <MenuItemIcon>
                                        <Plus aria-hidden="true" />
                                      </MenuItemIcon>
                                      Add Extra Bed
                                    </MenuItem>
                                    <MenuItem value="manageBeds">
                                      <MenuItemIcon>
                                        <BedDouble aria-hidden="true" />
                                      </MenuItemIcon>
                                      Manage / Delete Beds
                                    </MenuItem>
                                    <MenuItem value="maintenance">
                                      <MenuItemIcon>
                                        <Wrench aria-hidden="true" />
                                      </MenuItemIcon>
                                      {room.status === "MAINTENANCE"
                                        ? "Mark Active"
                                        : "Mark Maintenance"}
                                    </MenuItem>
                                    <MenuItem value="delete" destructive>
                                      <MenuItemIcon>
                                        <Trash2 aria-hidden="true" />
                                      </MenuItemIcon>
                                      Delete Room
                                    </MenuItem>
                                  </MenuContent>
                                </Menu>
                              </div>

                              {/* Interactive Bed Chips */}
                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                                {(room.beds || []).map((bed) => (
                                  <button
                                    key={bed._id}
                                    type="button"
                                    onClick={() => {
                                      if (bed.status === "VACANT" || bed.status === "RESERVED") {
                                        setOnboardBed(bed);
                                      } else if (bed.status === "OCCUPIED" && bed.currentTenant) {
                                        setOccupiedBedTarget(bed);
                                      } else if (bed.status === "MAINTENANCE") {
                                        setManageBedsRoom(room);
                                      }
                                    }}
                                    className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                                      BED_CHIP_CLASS[bed.status] || BED_CHIP_CLASS.VACANT
                                    }`}
                                  >
                                    <div className="flex w-full items-center justify-between gap-1">
                                      <span className="font-bold">Bed {bed.bedNumber}</span>
                                      {bed.status === "VACANT" && (
                                        <UserPlus className="h-3 w-3 opacity-70" aria-hidden="true" />
                                      )}
                                    </div>
                                    <span className="w-full truncate text-[10px] opacity-85">
                                      {bed.currentTenant?.name
                                        ? bed.currentTenant.name
                                        : bed.status === "RESERVED"
                                          ? bed.reservedForName || "Reserved"
                                          : bed.hasRentOverride
                                            ? formatINR(bed.baseRent)
                                            : bed.status === "VACANT"
                                              ? "Tap to assign"
                                              : bed.status}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </Card>
                          ))}
                        </div>
                      )}
                    </div>
                  ),
                };
              })}
            />
          </>
        )}
      </div>

      {/* Edit Building */}
      <BuildingFormSheet
        open={editBuildingOpen}
        building={building}
        onClose={() => setEditBuildingOpen(false)}
        onSaved={loadDetail}
      />

      {/* Bulk Generate Floor Rooms */}
      <BulkRoomsSheet
        open={bulkOpen}
        building={building}
        defaultFloor={Number(activeFloor || 0)}
        onClose={() => setBulkOpen(false)}
        onCreated={loadDetail}
      />

      {/* Add Single Custom Room */}
      <BottomSheet
        open={addRoomOpen}
        onClose={() => setAddRoomOpen(false)}
        title="Add Custom Room"
        subtitle={building ? `Inside ${building.name} — beds are auto-created.` : ""}
      >
        <form onSubmit={handleAddRoom} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              id="add-rfloor"
              name="floor"
              label="Floor"
              value={rFloor}
              onValueChange={setRFloor}
              items={floorOptions.length ? floorOptions : [{ value: "0", label: "Ground Floor" }]}
            />
            <InputField
              id="add-rnum"
              name="roomNumber"
              label="Room Number"
              placeholder="e.g., 101 or Terrace-1"
              value={rNumber}
              onValueChange={setRNumber}
              required
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              id="add-rshare"
              name="sharingType"
              label="Sharing Type"
              value={rSharing}
              onValueChange={setRSharing}
              items={[
                { value: "SINGLE", label: "Single (1 bed)" },
                { value: "DOUBLE", label: "Double (2 beds)" },
                { value: "TRIPLE", label: "Triple (3 beds)" },
                { value: "QUAD", label: "Quad (4 beds)" },
                { value: "DORM", label: "Dorm (6 beds)" },
              ]}
            />
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-foreground">AC / Non-AC</span>
              <AppSegmentedControl
                ariaLabel="Add room cooling type"
                value={rType}
                onValueChange={(v) => setRType(v || "NON_AC")}
                className="w-full"
                options={[
                  { value: "NON_AC", label: "Non-AC" },
                  { value: "AC", label: "AC" },
                ]}
              />
            </div>
          </div>
          <NumberField
            id="add-rrent"
            name="baseRentRupees"
            label="Suggested Rent / Bed (INR, optional)"
            helper="You can set a different negotiated rent per tenant during onboarding."
            placeholder="e.g., 8500 (or leave 0)"
            min={0}
            step={500}
            value={rRent}
            onChange={(e) => setRRent(e.target.value)}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <SwitchField label="Attached Bathroom" checked={rBath} onCheckedChange={setRBath} />
            <SwitchField label="Balcony" checked={rBalcony} onCheckedChange={setRBalcony} />
          </div>
          <Button type="submit" loading={busy} className="w-full">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Room &amp; Beds
          </Button>
        </form>
      </BottomSheet>

      {/* Edit Room */}
      <BottomSheet
        open={Boolean(editRoomTarget)}
        onClose={() => setEditRoomTarget(null)}
        title={editRoomTarget ? `Edit Room ${editRoomTarget.roomNumber}` : "Edit Room"}
        subtitle="Changes to AC/Non-AC and sharing propagate to all beds in this room."
      >
        <form onSubmit={handleEditRoom} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <InputField
              id="er-num"
              name="roomNumber"
              label="Room Number"
              placeholder="e.g. 101"
              value={erNumber}
              onValueChange={setErNumber}
              required
            />
            <SelectField
              id="er-share"
              name="sharingType"
              label="Sharing Type"
              value={erSharing}
              onValueChange={setErSharing}
              items={[
                { value: "SINGLE", label: "Single" },
                { value: "DOUBLE", label: "Double" },
                { value: "TRIPLE", label: "Triple" },
                { value: "QUAD", label: "Quad" },
                { value: "DORM", label: "Dorm" },
              ]}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-foreground">AC / Non-AC</span>
              <AppSegmentedControl
                ariaLabel="Edit room cooling type"
                value={erType}
                onValueChange={(v) => setErType(v || "NON_AC")}
                className="w-full"
                options={[
                  { value: "NON_AC", label: "Non-AC" },
                  { value: "AC", label: "AC" },
                ]}
              />
            </div>
            <NumberField
              id="er-rent"
              name="baseRentRupees"
              label="Suggested Rent / Bed (INR)"
              placeholder="e.g. 7500"
              helper="Existing occupied tenants keep their agreed rent unless toggled below."
              min={0}
              step={500}
              value={erRent}
              onChange={(e) => setErRent(e.target.value)}
            />
          </div>
          <SwitchField
            label="Update current tenants' monthly rent too"
            description="Off by default so existing signed tenant rents remain unchanged."
            checked={erApplyTenants}
            onCheckedChange={setErApplyTenants}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <SwitchField
              label="Attached Bathroom"
              checked={erBath}
              onCheckedChange={setErBath}
            />
            <SwitchField label="Balcony" checked={erBalcony} onCheckedChange={setErBalcony} />
          </div>
          <Button type="submit" loading={busy} className="w-full">
            Save Room Changes
          </Button>
        </form>
      </BottomSheet>

      {/* Add Bed to Existing Room */}
      <BottomSheet
        open={Boolean(addBedRoom)}
        onClose={() => setAddBedRoom(null)}
        title={addBedRoom ? `Add Extra Bed to Room ${addBedRoom.roomNumber}` : "Add Bed"}
      >
        <form onSubmit={handleAddBed} className="space-y-4">
          <InputField
            id="ab-label"
            name="bedNumber"
            label="Bed Label (optional)"
            placeholder="Auto-assigned (e.g., C or D)"
            value={newBedLabel}
            onValueChange={setNewBedLabel}
          />
          <NumberField
            id="ab-rent"
            name="baseRentRupees"
            label="Custom Rent Override (INR, optional)"
            min={0}
            step={500}
            placeholder={
              addBedRoom ? `Room default: ${addBedRoom.baseRent / 100}` : "Leave blank for room default"
            }
            value={newBedRentOverride}
            onChange={(e) => setNewBedRentOverride(e.target.value)}
          />
          <Button type="submit" loading={busy} className="w-full">
            Add Bed
          </Button>
        </form>
      </BottomSheet>

      {/* Onboard Tenant Directly from Vacant Bed */}
      <BottomSheet
        open={Boolean(onboardBed)}
        onClose={() => setOnboardBed(null)}
        title="Onboard Tenant"
        subtitle={
          onboardBed && building
            ? `${building.name} · ${formatFloorLabel(onboardBed.floor)} · Room ${onboardBed.roomNumber} (${onboardBed.roomType === "AC" ? "AC" : "Non-AC"}) · Bed ${onboardBed.bedNumber}`
            : ""
        }
      >
        {onboardBed && (
          <OnboardingStepperForm
            bed={onboardBed}
            busy={busy}
            actorRole="OWNER"
            onSubmit={handleOnboardSubmit}
          />
        )}
      </BottomSheet>

      {/* Delete Room Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteRoomTarget)}
        onClose={() => setDeleteRoomTarget(null)}
        onConfirm={handleDeleteRoom}
        loading={busy}
        variant="danger"
        confirmLabel="Delete Room"
        title={deleteRoomTarget ? `Delete Room ${deleteRoomTarget.roomNumber}?` : "Delete Room"}
        message="This permanently removes this room and its vacant beds. Blocked if any bed is occupied or reserved."
      />

      {/* Manage / Delete Beds Sheet */}
      <BottomSheet
        open={Boolean(manageBedsRoom)}
        onClose={() => setManageBedsRoom(null)}
        title={manageBedsRoom ? `Manage Beds — Room ${manageBedsRoom.roomNumber}` : "Manage Beds"}
        subtitle="Delete vacant/maintenance beds, delete a tenant, or add an extra bed."
      >
        {manageBedsRoom && (
          <div className="space-y-3">
            <div className="divide-y divide-border rounded-2xl border border-border bg-background/40">
              {(manageBedsRoom.beds || []).map((bed) => (
                <div
                  key={bed._id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-foreground">Bed {bed.bedNumber}</span>
                      <StatusPill status={bed.status} />
                    </div>
                    <p className="tabular-nums mt-0.5 text-muted-foreground">
                      {bed.currentTenant?.name
                        ? `Tenant: ${bed.currentTenant.name}`
                        : bed.status === "RESERVED"
                          ? `Reserved: ${bed.reservedForName || "Guest"}`
                          : `Rent: ${formatINR(bed.baseRent)}/mo${bed.hasRentOverride ? " (custom)" : ""}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {bed.status === "OCCUPIED" && bed.currentTenant ? (
                      <Button
                        variant="danger"
                        className="min-h-[36px] px-3 text-xs"
                        onClick={() => {
                          setDeleteTenantTarget({
                            _id: bed.currentTenant._id,
                            name: bed.currentTenant.name,
                            phone: bed.currentTenant.phone || "",
                            role: "TENANT",
                            status: bed.currentTenant.status || "ACTIVE",
                            roomNumber: bed.roomNumber,
                            bedNumber: bed.bedNumber,
                            currentBedId: bed._id,
                          });
                          setManageBedsRoom(null);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete Tenant
                      </Button>
                    ) : bed.status === "VACANT" || bed.status === "MAINTENANCE" ? (
                      <Button
                        variant="danger"
                        className="min-h-[36px] px-3 text-xs"
                        onClick={() => setDeleteBedTarget(bed)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete Bed
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setAddBedRoom(manageBedsRoom);
                setManageBedsRoom(null);
                setNewBedLabel("");
                setNewBedRentOverride("");
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Extra Bed to Room {manageBedsRoom.roomNumber}
            </Button>
          </div>
        )}
      </BottomSheet>

      {/* Occupied Bed Quick Actions */}
      <BottomSheet
        open={Boolean(occupiedBedTarget)}
        onClose={() => setOccupiedBedTarget(null)}
        title={
          occupiedBedTarget
            ? `Room ${occupiedBedTarget.roomNumber} · Bed ${occupiedBedTarget.bedNumber}`
            : "Occupant"
        }
        subtitle={occupiedBedTarget?.currentTenant?.name || ""}
      >
        {occupiedBedTarget?.currentTenant && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-border bg-background/60 p-3">
              <p className="font-bold text-foreground">{occupiedBedTarget.currentTenant.name}</p>
              <p className="tabular-nums text-muted-foreground">
                {occupiedBedTarget.currentTenant.phone || ""} ·{" "}
                {formatINR(occupiedBedTarget.currentTenant.monthlyRent)}/mo
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link
                href="/owner/rooms"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:bg-muted"
              >
                Shift / Checkout
              </Link>
              <Button
                variant="danger"
                onClick={() => {
                  setDeleteTenantTarget({
                    _id: occupiedBedTarget.currentTenant._id,
                    name: occupiedBedTarget.currentTenant.name,
                    phone: occupiedBedTarget.currentTenant.phone || "",
                    role: "TENANT",
                    status: occupiedBedTarget.currentTenant.status || "ACTIVE",
                    roomNumber: occupiedBedTarget.roomNumber,
                    bedNumber: occupiedBedTarget.bedNumber,
                    currentBedId: occupiedBedTarget._id,
                  });
                  setOccupiedBedTarget(null);
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete Tenant
              </Button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Delete Bed Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteBedTarget)}
        onClose={() => setDeleteBedTarget(null)}
        onConfirm={handleDeleteBed}
        loading={busy}
        variant="danger"
        confirmLabel="Delete Bed"
        title={deleteBedTarget ? `Delete Bed ${deleteBedTarget.bedNumber}?` : "Delete Bed"}
        message={
          deleteBedTarget
            ? `Permanently delete Bed ${deleteBedTarget.bedNumber} from Room ${deleteBedTarget.roomNumber}?`
            : ""
        }
      />

      {/* Soft Delete Tenant Sheet */}
      <SoftDeleteAccountSheet
        account={deleteTenantTarget}
        open={Boolean(deleteTenantTarget)}
        onClose={() => setDeleteTenantTarget(null)}
        onDeleted={loadDetail}
      />
    </>
  );
}
