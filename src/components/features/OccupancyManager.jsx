"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@ui-sdk/react/autocomplete";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@ui-sdk/react/hover-card";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { Toolbar } from "@ui-sdk/react/toolbar";
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemIndicator,
  TreeItemLabel,
} from "@ui-sdk/react/tree";
import { Badge } from "@/components/keyframery/badge";
import {
  ArrowLeftRight,
  BedDouble,
  Building2,
  CalendarClock,
  ChevronRight,
  KeyRound,
  LogOut,
  MoreVertical,
  Plus,
  Search,
  Snowflake,
  Trash2,
  UserPlus,
  Wrench,
} from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppMeter,
  AppSegmentedControl,
  BottomSheet,
  Button,
  Card,
  ComboboxField,
  ConfirmDialog,
  DatePickerField,
  EmptyState,
  InputField,
  NumberField,
  PasswordField,
  SelectField,
  SkeletonCard,
  StatusPill,
  RadioGroupField,
} from "@/components/ui/Primitives.jsx";
import { OnboardingStepperForm } from "@/components/features/OnboardingStepperForm.jsx";
import { SoftDeleteAccountSheet } from "@/components/features/SoftDeleteAccountSheet.jsx";
import { formatDateDDMMMYYYY, formatINR, getTodayIstInputValue } from "@/lib/clientFormat.js";
import {
  calculateCheckoutSettlement,
  splitOpenSubscriptionDues,
} from "@/lib/checkoutCalc.js";

export function OccupancyManager({ role = "OWNER", onDataChange = null }) {
  const { showToast } = useToast();
  const [beds, setBeds] = useState([]);
  const [buildings, setBuildings] = useState([]);
  const [payByTenant, setPayByTenant] = useState({});
  const [buildingFilter, setBuildingFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [viewMode, setViewMode] = useState("GRID");
  const [searchQuery, setSearchQuery] = useState("");

  // Sheets & dialogs
  const [addBedOpen, setAddBedOpen] = useState(false);
  const [selectedBed, setSelectedBed] = useState(null);
  const [actionSheet, setActionSheet] = useState(null); // "RESERVE" | "ONBOARD" | "SHIFT" | "CHECKOUT" | "PIN_RESET"
  const [cancelTarget, setCancelTarget] = useState(null);
  const [deleteTenantTarget, setDeleteTenantTarget] = useState(null);
  const [deleteBedTarget, setDeleteBedTarget] = useState(null);
  const [deleteRoomTarget, setDeleteRoomTarget] = useState(null);
  const [checkoutConfirmOpen, setCheckoutConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Add Bed form
  const [newFloor, setNewFloor] = useState("1");
  const [newRoom, setNewRoom] = useState("");
  const [newBedNum, setNewBedNum] = useState("");
  const [newSharing, setNewSharing] = useState("DOUBLE");
  const [newRoomType, setNewRoomType] = useState("NON_AC");
  const [newRent, setNewRent] = useState("8500");

  // Reserve form
  const [resName, setResName] = useState("");
  const [resPhone, setResPhone] = useState("");
  const [resAdvance, setResAdvance] = useState("2000");
  const [resDate, setResDate] = useState(getTodayIstInputValue());

  // Shift form
  const [shiftTargetBedId, setShiftTargetBedId] = useState("");
  const [shiftDate, setShiftDate] = useState(getTodayIstInputValue());
  const [shiftRent, setShiftRent] = useState("");
  const [shiftReason, setShiftReason] = useState("");

  // Checkout form
  const [coDate, setCoDate] = useState(getTodayIstInputValue());
  const [coAdv, setCoAdv] = useState("0");
  const [coDamages, setCoDamages] = useState("0");
  const [coPenalty, setCoPenalty] = useState("0");
  const [coUtr, setCoUtr] = useState("");
  const [coNotes, setCoNotes] = useState("");
  const [coRefundPaidNow, setCoRefundPaidNow] = useState(true);
  const [coRefundMode, setCoRefundMode] = useState("UPI");
  const [coPreviewLoading, setCoPreviewLoading] = useState(false);
  const [coPreviewError, setCoPreviewError] = useState("");
  const [coBaseData, setCoBaseData] = useState(null);

  // PIN Reset
  const [resetPinVal, setResetPinVal] = useState("");

  const loadBeds = useCallback(async () => {
    try {
      const [res, psRes] = await Promise.all([
        apiFetch("/api/rooms"),
        apiFetch("/api/tenants/payment-summary").catch(() => null),
      ]);
      setBeds(res.beds || []);
      setBuildings(res.buildings || []);
      const map = {};
      for (const t of psRes?.tenants || []) map[String(t.tenantId)] = t;
      setPayByTenant(map);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadBeds();
  }, [loadBeds]);

  const searchItems = useMemo(
    () =>
      beds.map((b) => ({
        value: `${b.roomNumber} ${b.currentTenant?.name || b.reservedForName || b.bedNumber}`.trim(),
        label: `Room ${b.roomNumber} · Bed ${b.bedNumber}${
          b.currentTenant?.name ? ` (${b.currentTenant.name})` : ""
        }`,
        bedId: b._id,
      })),
    [beds]
  );

  const filteredBeds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return beds.filter((b) => {
      if (buildingFilter !== "ALL" && b.buildingId !== buildingFilter) return false;
      if (statusFilter !== "ALL" && b.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${b.buildingName || ""} ${b.buildingCode || ""} ${b.roomNumber} ${b.bedNumber} ${b.currentTenant?.name || ""} ${
        b.reservedForName || ""
      }`.toLowerCase();
      return hay.includes(q);
    });
  }, [beds, buildingFilter, statusFilter, searchQuery]);

  const floors = useMemo(() => {
    const map = new Map();
    for (const b of filteredBeds) {
      if (!map.has(b.floor)) map.set(b.floor, new Map());
      const roomMap = map.get(b.floor);
      const roomKey = `${b.buildingId || "default"}:${b.roomNumber}`;
      if (!roomMap.has(roomKey)) roomMap.set(roomKey, []);
      roomMap.get(roomKey).push(b);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([floor, roomMap]) => ({
        floor,
        rooms: Array.from(roomMap.entries()).sort((a, b) =>
          (a[1][0]?.roomNumber || a[0]).localeCompare(b[1][0]?.roomNumber || b[0], undefined, {
            numeric: true,
          })
        ),
      }));
  }, [filteredBeds]);

  const vacantBeds = useMemo(() => beds.filter((b) => b.status === "VACANT"), [beds]);
  const occupiedCount = useMemo(
    () => beds.filter((b) => b.status === "OCCUPIED").length,
    [beds]
  );

  const loadCheckoutPreview = useCallback(async (tenantId) => {
    if (!tenantId) return;
    setCoPreviewLoading(true);
    setCoPreviewError("");
    setCoBaseData(null);
    try {
      const stmt = await apiFetch(`/api/tenants/${tenantId}/statement`);
      const dues = splitOpenSubscriptionDues(stmt?.subscriptions || []);
      const hasReceipt = (stmt?.summary?.depositsCollected || 0) > 0;
      const heldPaise = hasReceipt
        ? Number(stmt?.summary?.netDepositBalance || 0)
        : stmt?.tenant?.depositStatus === "PENDING_COLLECTION"
          ? 0
          : Number(stmt?.tenant?.securityDeposit || 0);
      setCoBaseData({
        securityDepositPaise: heldPaise,
        agreedDepositPaise: Number(stmt?.tenant?.securityDeposit || 0),
        depositStatus: stmt?.summary?.depositStatus || stmt?.tenant?.depositStatus || "NOT_APPLICABLE",
        depositTerms: stmt?.tenant?.depositTerms || "",
        outstandingRentPaise: dues.outstandingRentPaise,
        electricityDuesPaise: dues.electricityDuesPaise,
      });
    } catch (err) {
      setCoPreviewError(err.message || "Could not load live dues for preview.");
    } finally {
      setCoPreviewLoading(false);
    }
  }, []);

  const checkoutPreview = useMemo(() => {
    if (!coBaseData) return null;
    const toPaise = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
    };
    return calculateCheckoutSettlement({
      securityDepositPaise: coBaseData.securityDepositPaise,
      advanceAdjustmentPaise: role === "OWNER" ? toPaise(coAdv) : 0,
      outstandingRentPaise: coBaseData.outstandingRentPaise,
      electricityDuesPaise: coBaseData.electricityDuesPaise,
      damagesPaise: toPaise(coDamages),
      noticePenaltyPaise: toPaise(coPenalty),
    });
  }, [coBaseData, coAdv, coDamages, coPenalty, role]);

  const openBedAction = (bed, mode) => {
    setSelectedBed(bed);
    setActionSheet(mode);
    if (mode === "SHIFT") {
      const firstVacant = vacantBeds[0];
      setShiftTargetBedId(firstVacant?._id || "");
      setShiftRent(firstVacant ? String(firstVacant.baseRent / 100) : "");
    }
    if (mode === "CHECKOUT" && bed?.currentTenant?._id) {
      setCoAdv("0");
      setCoDamages("0");
      setCoPenalty("0");
      setCoUtr("");
      setCoNotes("");
      loadCheckoutPreview(bed.currentTenant._id);
    }
  };

  const handleAddBed = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch("/api/rooms", {
        method: "POST",
        body: {
          floor: Number(newFloor),
          roomNumber: newRoom.trim(),
          bedNumber: newBedNum.trim(),
          sharingType: newSharing,
          roomType: newRoomType,
          baseRentRupees: Number(newRent),
        },
      });
      showToast("Room/Bed created");
      setAddBedOpen(false);
      setNewBedNum("");
      await loadBeds();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleReserve = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch("/api/reservations", {
        method: "POST",
        body: {
          bedId: selectedBed._id,
          reservedForName: resName.trim(),
          reservedForPhone: resPhone.trim(),
          advanceAmountRupees: Number(resAdvance || 0),
          expectedCheckInDate: resDate,
        },
      });
      showToast("Bed reserved");
      setActionSheet(null);
      setSelectedBed(null);
      await loadBeds();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCancelReservation = async (bedId) => {
    setBusy(true);
    try {
      await apiFetch(`/api/reservations/${bedId}`, { method: "DELETE" });
      showToast("Reservation cancelled");
      setCancelTarget(null);
      setSelectedBed(null);
      await loadBeds();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMaintenance = async (bed) => {
    setBusy(true);
    try {
      const nextStatus = bed.status === "MAINTENANCE" ? "VACANT" : "MAINTENANCE";
      await apiFetch(`/api/rooms/${bed._id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      showToast(`Bed marked ${nextStatus}`);
      setSelectedBed(null);
      await loadBeds();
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
      showToast("Tenant onboarded & billing cycle started");
      setActionSheet(null);
      setSelectedBed(null);
      await loadBeds();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleShift = async (e) => {
    e.preventDefault();
    if (!selectedBed?.currentTenant?._id) return;
    setBusy(true);
    try {
      await apiFetch(`/api/tenants/${selectedBed.currentTenant._id}/shift`, {
        method: "POST",
        body: {
          targetBedId: shiftTargetBedId,
          effectiveDate: shiftDate,
          newMonthlyRentRupees: shiftRent ? Number(shiftRent) : undefined,
          reason: shiftReason.trim() || "Room shift",
        },
      });
      showToast("Room shifted successfully");
      setActionSheet(null);
      setSelectedBed(null);
      await loadBeds();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const executeCheckout = async () => {
    if (!selectedBed?.currentTenant?._id) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/tenants/${selectedBed.currentTenant._id}/checkout`, {
        method: "POST",
        body: {
          checkoutDate: coDate,
          advanceAdjustmentRupees: Number(coAdv || 0),
          damagesRupees: Number(coDamages || 0),
          noticePenaltyRupees: Number(coPenalty || 0),
          refundPaidNow: coRefundPaidNow,
          refundMode: coRefundMode,
          refundUtr: coUtr.trim(),
          notes: coNotes.trim(),
        },
      });
      showToast(
        res.settlement.refundStatus === "PENDING"
          ? `Checkout completed. Refund of ${formatINR(res.settlement.netRefund)} queued in Deposits.`
          : `Checkout completed. Net Refund: ${formatINR(res.settlement.netRefund)}`
      );
      setCheckoutConfirmOpen(false);
      setActionSheet(null);
      setSelectedBed(null);
      await loadBeds();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePinReset = async (e) => {
    e.preventDefault();
    if (!selectedBed?.currentTenant?._id) return;
    setBusy(true);
    try {
      await apiFetch("/api/auth/pin-reset", {
        method: "POST",
        body: { targetUserId: selectedBed.currentTenant._id, newPin: resetPinVal.trim() },
      });
      showToast("Tenant 4-digit PIN reset & active sessions revoked");
      setActionSheet(null);
      setResetPinVal("");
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
      await apiFetch(`/api/rooms/${deleteBedTarget._id}`, { method: "DELETE" });
      showToast(`Deleted Bed ${deleteBedTarget.bedNumber} from Room ${deleteBedTarget.roomNumber}`);
      setDeleteBedTarget(null);
      setSelectedBed(null);
      await loadBeds();
      onDataChange?.();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!deleteRoomTarget?.roomId) return;
    setBusy(true);
    try {
      await apiFetch(`/api/rooms/entity/${deleteRoomTarget.roomId}`, { method: "DELETE" });
      showToast(`Deleted Room ${deleteRoomTarget.roomNumber}`);
      setDeleteRoomTarget(null);
      setSelectedBed(null);
      await loadBeds();
      onDataChange?.();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const buildTenantDeleteAccount = (bed) => {
    if (!bed?.currentTenant?._id) return null;
    return {
      _id: bed.currentTenant._id,
      name: bed.currentTenant.name,
      phone: bed.currentTenant.phone || "",
      role: "TENANT",
      status: bed.currentTenant.status || "ACTIVE",
      roomNumber: bed.roomNumber,
      bedNumber: bed.bedNumber,
      currentBedId: bed._id,
    };
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="hidden lg:block">
          <h2 className="font-display text-lg font-bold text-foreground">
            Bed Map &amp; Occupancy
          </h2>
          <p className="text-xs text-muted-foreground">
            Tap any bed to onboard, reserve, shift, or settle checkout
          </p>
        </div>
        <Toolbar aria-label="Occupancy actions" className="flex w-full items-center justify-between gap-2 lg:w-auto">
          <div className="hidden sm:block">
            <AppSegmentedControl
              ariaLabel="Occupancy View"
              value={viewMode}
              onValueChange={(v) => setViewMode(v || "GRID")}
              options={[
                { value: "GRID", label: "Cards" },
                { value: "TREE", label: "Tree" },
              ]}
            />
          </div>
          <Button onClick={() => setAddBedOpen(true)} className="w-full sm:w-auto">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Room / Bed
          </Button>
        </Toolbar>
      </div>

      {beds.length > 0 && (
        <Card>
          <AppMeter
            label="Property Occupancy"
            value={occupiedCount}
            max={beds.length}
            valueText={`${occupiedCount} / ${beds.length} beds occupied`}
          />
        </Card>
      )}

      {/* Search + Status Filter */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <Autocomplete
          items={searchItems}
          value={searchQuery}
          onValueChange={setSearchQuery}
        >
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <AutocompleteInput
              aria-label="Search room or occupant"
              placeholder="Search room, bed, or tenant…"
              className="min-h-[42px] w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <AutocompleteContent
              sideOffset={6}
              className="z-50 max-h-60 min-w-[var(--anchor-width)] overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 shadow-lg"
            >
              <AutocompleteEmpty className="px-3 py-3 text-center text-xs text-muted-foreground">
                No matching rooms or tenants
              </AutocompleteEmpty>
              <AutocompleteList>
                {searchItems.map((it) => (
                  <AutocompleteItem
                    key={it.bedId}
                    value={it.value}
                    className="flex cursor-pointer items-center rounded-xl px-3 py-2 text-xs font-medium text-foreground data-[highlighted]:bg-primary-soft data-[highlighted]:text-primary"
                  >
                    {it.label}
                  </AutocompleteItem>
                ))}
              </AutocompleteList>
            </AutocompleteContent>
          </div>
        </Autocomplete>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {buildings.length > 1 && (
            <div className="w-full sm:w-48">
              <SelectField
                id="occ-building-filter"
                name="buildingFilter"
                value={buildingFilter}
                onValueChange={(v) => setBuildingFilter(v || "ALL")}
                items={[
                  { value: "ALL", label: `All Buildings (${buildings.length})` },
                  ...buildings.map((b) => ({
                    value: b._id,
                    label: `${b.code} — ${b.name}`,
                  })),
                ]}
              />
            </div>
          )}
          <AppSegmentedControl
            ariaLabel="Filter beds by status"
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v || "ALL")}
            options={[
              { value: "ALL", label: "ALL" },
              { value: "VACANT", label: "VACANT" },
              { value: "OCCUPIED", label: "OCCUPIED" },
              { value: "RESERVED", label: "RESERVED" },
              { value: "MAINTENANCE", label: "MAINT" },
            ]}
          />
        </div>
      </div>

      {loading ? (
        <SkeletonCard lines={5} />
      ) : floors.length === 0 ? (
        <EmptyState
          icon={BedDouble}
          title="No beds match this view"
          description="Add rooms/beds or clear your current filter."
          action={
            <Button onClick={() => setAddBedOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Add Room / Bed
            </Button>
          }
        />
      ) : viewMode === "TREE" ? (
        <Card>
          <Tree
            aria-label="Floor Room Bed Hierarchy"
            defaultExpanded={floors.map((f) => `floor-${f.floor}`)}
            className="space-y-1 text-sm"
          >
            {floors.map(({ floor, rooms }) => (
              <TreeItem key={`floor-${floor}`} value={`floor-${floor}`}>
                <TreeItemLabel className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 font-display font-bold text-foreground hover:bg-muted/60">
                  <TreeItemIndicator className="text-muted-foreground transition-transform [&[data-open]]:rotate-90">
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </TreeItemIndicator>
                  <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>{floor === 0 ? "Ground Floor" : `Floor ${floor}`}</span>
                </TreeItemLabel>
                <TreeGroup className="ml-5 space-y-1 border-l border-border pl-3">
                  {rooms.map(([roomKey, roomBeds]) => (
                    <TreeItem key={`room-${roomKey}`} value={`room-${roomKey}`}>
                      <TreeItemLabel className="flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1 text-xs font-bold text-foreground hover:bg-muted/60">
                        <TreeItemIndicator className="text-muted-foreground transition-transform [&[data-open]]:rotate-90">
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </TreeItemIndicator>
                        <span className="tabular-nums">
                          {buildingFilter === "ALL" && roomBeds[0]?.buildingCode
                            ? `[${roomBeds[0].buildingCode}] `
                            : ""}
                          Room {roomBeds[0]?.roomNumber} ({roomBeds[0]?.sharingType} ·{" "}
                          {roomBeds[0]?.roomType === "AC" ? "AC" : "Non-AC"})
                        </span>
                      </TreeItemLabel>
                      <TreeGroup className="ml-5 space-y-1 border-l border-border pl-3">
                        {roomBeds.map((bed) => (
                          <TreeItem key={bed._id} value={bed._id}>
                            <TreeItemLabel
                              onClick={() => {
                                setSelectedBed(bed);
                                setActionSheet(null);
                              }}
                              className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs hover:bg-primary-soft/50"
                            >
                              <span className="tabular-nums font-medium text-foreground">
                                Bed {bed.bedNumber} ·{" "}
                                {bed.currentTenant?.name ||
                                  (bed.reservedForName
                                    ? `Reserved: ${bed.reservedForName}`
                                    : formatINR(bed.baseRent))}
                              </span>
                              <StatusPill status={bed.status} />
                            </TreeItemLabel>
                          </TreeItem>
                        ))}
                      </TreeGroup>
                    </TreeItem>
                  ))}
                </TreeGroup>
              </TreeItem>
            ))}
          </Tree>
        </Card>
      ) : (
        <div className="space-y-5">
          {floors.map(({ floor, rooms }) => (
            <div key={floor} className="space-y-2.5">
              <h2 className="font-display text-sm font-bold text-foreground">
                {floor === 0 ? "Ground Floor" : `Floor ${floor}`}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {rooms.map(([roomKey, roomBeds]) => (
                  <Card key={roomKey}>
                    <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-border pb-2">
                      <span className="tabular-nums font-display text-sm font-bold text-foreground">
                        {buildingFilter === "ALL" && roomBeds[0]?.buildingCode
                          ? `[${roomBeds[0].buildingCode}] `
                          : ""}
                        Room {roomBeds[0]?.roomNumber}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={roomBeds[0]?.roomType === "AC" ? "default" : "secondary"}
                          className={
                            roomBeds[0]?.roomType === "AC"
                              ? "bg-info-soft text-info shadow-none"
                              : ""
                          }
                        >
                          {roomBeds[0]?.roomType === "AC" && (
                            <Snowflake className="h-3 w-3" aria-hidden="true" />
                          )}
                          {roomBeds[0]?.roomType === "AC" ? "AC" : "Non-AC"}
                        </Badge>
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {roomBeds[0]?.sharingType}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {roomBeds.map((bed) => (
                        <div
                          key={bed._id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/70 px-3 py-2"
                        >
                          <HoverCard>
                            <HoverCardTrigger
                              render={
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBed(bed);
                                    setActionSheet(null);
                                  }}
                                  className="min-w-0 flex-1 text-left"
                                />
                              }
                            >
                              <p className="tabular-nums text-xs font-bold text-foreground">
                                Bed {bed.bedNumber} · {formatINR(bed.baseRent)}
                              </p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {bed.currentTenant?.name ||
                                  (bed.reservedForName
                                    ? `Reserved: ${bed.reservedForName}`
                                    : "Available")}
                              </p>
                              {bed.currentTenant && payByTenant[String(bed.currentTenant._id)] ? (() => {
                                const pt = payByTenant[String(bed.currentTenant._id)];
                                return (
                                  <p
                                    className={`mt-0.5 truncate text-[10px] font-bold ${
                                      pt.actionableDuePaise > 0
                                        ? "text-danger"
                                        : pt.pendingProofTotalPaise > 0
                                          ? "text-info"
                                          : "text-success"
                                    }`}
                                  >
                                    {pt.actionableDuePaise > 0
                                      ? `Due ${formatINR(pt.actionableDuePaise)}`
                                      : pt.pendingProofTotalPaise > 0
                                        ? "Proof pending"
                                        : "Paid"}
                                  </p>
                                );
                              })() : null}
                            </HoverCardTrigger>
                            <HoverCardContent
                              sideOffset={6}
                              className="z-50 hidden w-64 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-xl lg:block"
                            >
                              <p className="font-bold text-foreground">
                                Room {bed.roomNumber} · Bed {bed.bedNumber}
                              </p>
                              <p className="mt-1 text-muted-foreground">
                                {bed.currentTenant
                                  ? `Occupant: ${bed.currentTenant.name} (${formatINR(
                                      bed.currentTenant.monthlyRent
                                    )}/mo)`
                                  : bed.reservedForName
                                    ? `Reserved for ${bed.reservedForName}`
                                    : `Vacant · Base rent ${formatINR(bed.baseRent)}`}
                              </p>
                            </HoverCardContent>
                          </HoverCard>

                          <div className="flex items-center gap-1.5">
                            <StatusPill status={bed.status} />
                            <Menu
                              onAction={(act) => {
                                if (act === "inspect") {
                                  setSelectedBed(bed);
                                  setActionSheet(null);
                                } else if (act === "onboard") {
                                  openBedAction(bed, "ONBOARD");
                                } else if (act === "reserve") {
                                  openBedAction(bed, "RESERVE");
                                } else if (act === "shift") {
                                  openBedAction(bed, "SHIFT");
                                } else if (act === "checkout") {
                                  openBedAction(bed, "CHECKOUT");
                                } else if (act === "pin") {
                                  openBedAction(bed, "PIN_RESET");
                                } else if (act === "deleteTenant") {
                                  setDeleteTenantTarget(buildTenantDeleteAccount(bed));
                                } else if (act === "deleteBed") {
                                  setDeleteBedTarget(bed);
                                } else if (act === "deleteRoom") {
                                  setDeleteRoomTarget(bed);
                                }
                              }}
                            >
                              <MenuTrigger
                                aria-label={`Actions for Room ${bed.roomNumber} Bed ${bed.bedNumber}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-white"
                              >
                                <MoreVertical className="h-4 w-4" aria-hidden="true" />
                              </MenuTrigger>
                              <MenuContent className="z-50 w-44 rounded-2xl border border-border bg-surface p-1.5 text-xs shadow-lg">
                                <MenuItem
                                  value="inspect"
                                  className="cursor-pointer rounded-xl px-3 py-2 font-medium text-foreground data-[highlighted]:bg-primary-soft data-[highlighted]:text-primary"
                                >
                                  Inspect Bed
                                </MenuItem>
                                {bed.status === "VACANT" && (
                                  <>
                                    <MenuItem
                                      value="onboard"
                                      className="cursor-pointer rounded-xl px-3 py-2 font-medium text-foreground data-[highlighted]:bg-primary-soft data-[highlighted]:text-primary"
                                    >
                                      Onboard Tenant
                                    </MenuItem>
                                    <MenuItem
                                      value="reserve"
                                      className="cursor-pointer rounded-xl px-3 py-2 font-medium text-foreground data-[highlighted]:bg-primary-soft data-[highlighted]:text-primary"
                                    >
                                      Reserve Bed
                                    </MenuItem>
                                  </>
                                )}
                                {bed.status === "OCCUPIED" && (
                                  <>
                                    <MenuItem
                                      value="shift"
                                      className="cursor-pointer rounded-xl px-3 py-2 font-medium text-foreground data-[highlighted]:bg-primary-soft data-[highlighted]:text-primary"
                                    >
                                      Shift Room
                                    </MenuItem>
                                    <MenuItem
                                      value="pin"
                                      className="cursor-pointer rounded-xl px-3 py-2 font-medium text-foreground data-[highlighted]:bg-primary-soft data-[highlighted]:text-primary"
                                    >
                                      Reset PIN
                                    </MenuItem>
                                    <MenuItem
                                      value="checkout"
                                      className="cursor-pointer rounded-xl px-3 py-2 font-medium text-danger data-[highlighted]:bg-danger-soft"
                                    >
                                      Checkout
                                    </MenuItem>
                                    {role === "OWNER" && (
                                      <MenuItem
                                        value="deleteTenant"
                                        className="cursor-pointer rounded-xl px-3 py-2 font-medium text-danger data-[highlighted]:bg-danger-soft"
                                      >
                                        Delete Tenant
                                      </MenuItem>
                                    )}
                                  </>
                                )}
                                {role === "OWNER" &&
                                  (bed.status === "VACANT" || bed.status === "MAINTENANCE") && (
                                    <MenuItem
                                      value="deleteBed"
                                      className="cursor-pointer rounded-xl px-3 py-2 font-medium text-danger data-[highlighted]:bg-danger-soft"
                                    >
                                      Delete Bed
                                    </MenuItem>
                                  )}
                                {role === "OWNER" && bed.roomId && (
                                  <MenuItem
                                    value="deleteRoom"
                                    className="cursor-pointer rounded-xl px-3 py-2 font-medium text-danger data-[highlighted]:bg-danger-soft"
                                  >
                                    Delete Room
                                  </MenuItem>
                                )}
                              </MenuContent>
                            </Menu>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Bed Inspector */}
      <BottomSheet
        open={Boolean(selectedBed && !actionSheet)}
        onClose={() => setSelectedBed(null)}
        title={
          selectedBed
            ? `Room ${selectedBed.roomNumber} · Bed ${selectedBed.bedNumber}`
            : ""
        }
        subtitle={
          selectedBed
            ? `${selectedBed.sharingType} · Base Rent ${formatINR(selectedBed.baseRent)}`
            : ""
        }
      >
        {selectedBed && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-background/70 p-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground">Current Status</span>
                <Badge variant="secondary">
                  {selectedBed.roomType === "AC" ? "AC Room" : "Non-AC Room"}
                </Badge>
              </div>
              <StatusPill status={selectedBed.status} />
            </div>

            {selectedBed.status === "OCCUPIED" && selectedBed.currentTenant && (
              <div className="space-y-2 rounded-xl border border-border p-3.5 text-xs">
                <p className="text-sm font-bold text-foreground">
                  {selectedBed.currentTenant.name}
                </p>
                {role === "OWNER" && selectedBed.currentTenant.phone && (
                  <p className="tabular-nums text-muted-foreground">
                    Mobile: {selectedBed.currentTenant.phone}
                  </p>
                )}
                <p className="tabular-nums text-muted-foreground">
                  Monthly Rent: {formatINR(selectedBed.currentTenant.monthlyRent)} · Joined{" "}
                  {formatDateDDMMMYYYY(selectedBed.currentTenant.joiningDate)}
                </p>

                {role === "OWNER" && (
                  <Link
                    href={`/owner/billing?q=${encodeURIComponent(selectedBed.currentTenant.name || "")}`}
                    className="inline-flex min-h-[38px] w-full items-center justify-center rounded-xl bg-primary-soft px-3 text-xs font-bold text-primary hover:bg-primary/15"
                  >
                    View Rent, AC &amp; Deposit Payments →
                  </Link>
                )}

                <div className="grid grid-cols-2 gap-2 pt-2">
                  <Button
                    variant="secondary"
                    onClick={() => openBedAction(selectedBed, "SHIFT")}
                  >
                    <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                    Shift Room
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => openBedAction(selectedBed, "PIN_RESET")}
                  >
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    Reset PIN
                  </Button>
                  <Button
                    variant="danger"
                    className={role === "OWNER" ? "" : "col-span-2"}
                    onClick={() => openBedAction(selectedBed, "CHECKOUT")}
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Checkout
                  </Button>
                  {role === "OWNER" && (
                    <Button
                      variant="danger"
                      onClick={() => {
                        setDeleteTenantTarget(buildTenantDeleteAccount(selectedBed));
                        setSelectedBed(null);
                      }}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Delete Tenant
                    </Button>
                  )}
                </div>
              </div>
            )}

            {selectedBed.status === "RESERVED" && (
              <div className="space-y-2 rounded-xl border border-warning/25 bg-warning-soft/60 p-3.5 text-xs">
                <p className="font-bold text-foreground">
                  Reserved for: {selectedBed.reservedForName} ({selectedBed.reservedForPhone})
                </p>
                <p className="tabular-nums text-muted-foreground">
                  Advance: {formatINR(selectedBed.reservedAdvanceAmount)} · Expected:{" "}
                  {formatDateDDMMMYYYY(selectedBed.expectedCheckInDate)}
                </p>
                <div className="flex gap-2 pt-2">
                  <Button
                    className="flex-1"
                    onClick={() => openBedAction(selectedBed, "ONBOARD")}
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    Confirm &amp; Onboard
                  </Button>
                  <Button
                    variant="danger"
                    loading={busy}
                    onClick={() => setCancelTarget(selectedBed)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {(selectedBed.status === "VACANT" || selectedBed.status === "MAINTENANCE") && (
              <div className="grid gap-2">
                {selectedBed.status === "VACANT" && (
                  <>
                    <Button onClick={() => openBedAction(selectedBed, "ONBOARD")}>
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      Onboard New Tenant
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => openBedAction(selectedBed, "RESERVE")}
                    >
                      <CalendarClock className="h-4 w-4" aria-hidden="true" />
                      Reserve Bed
                    </Button>
                  </>
                )}
                <Button
                  variant="secondary"
                  loading={busy}
                  onClick={() => handleToggleMaintenance(selectedBed)}
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                  {selectedBed.status === "MAINTENANCE"
                    ? "Mark Vacant (Ready)"
                    : "Mark Maintenance"}
                </Button>
                {role === "OWNER" && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      variant="danger"
                      onClick={() => setDeleteBedTarget(selectedBed)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Delete Bed
                    </Button>
                    {selectedBed.roomId && (
                      <Button
                        variant="danger"
                        onClick={() => setDeleteRoomTarget(selectedBed)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Delete Room {selectedBed.roomNumber}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Add Bed Sheet */}
      <BottomSheet
        open={addBedOpen}
        onClose={() => setAddBedOpen(false)}
        title="Add Room & Bed"
      >
        <form onSubmit={handleAddBed} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="add-floor"
              name="floor"
              label="Floor (0=Ground)"
              placeholder="e.g. 1"
              min={0}
              max={25}
              value={newFloor}
              onChange={(e) => setNewFloor(e.target.value)}
              required
            />
            <InputField
              id="add-room"
              name="roomNumber"
              label="Room No."
              placeholder="e.g. 101"
              value={newRoom}
              onValueChange={setNewRoom}
              required
            />
            <InputField
              id="add-bed"
              name="bedNumber"
              label="Bed Label"
              placeholder="e.g. A"
              value={newBedNum}
              onValueChange={setNewBedNum}
              required
            />
            <SelectField
              id="add-sharing"
              name="sharingType"
              label="Sharing"
              value={newSharing}
              onValueChange={setNewSharing}
              items={[
                { value: "SINGLE", label: "SINGLE" },
                { value: "DOUBLE", label: "DOUBLE" },
                { value: "TRIPLE", label: "TRIPLE" },
                { value: "QUAD", label: "QUAD" },
                { value: "DORM", label: "DORM" },
              ]}
            />
          </div>
          <RadioGroupField
            label="Room Climate Type"
            name="roomType"
            value={newRoomType}
            onValueChange={setNewRoomType}
            options={[
              { value: "AC", label: "AC Room", description: "Air-conditioned room" },
              { value: "NON_AC", label: "Non-AC Room", description: "Standard ventilated room" },
            ]}
          />
          <NumberField
            id="add-rent"
            name="baseRentRupees"
            label="Base Monthly Rent (INR)"
            placeholder="e.g. 8000"
            min={0}
            step={500}
            value={newRent}
            onChange={(e) => setNewRent(e.target.value)}
            required
          />
          <Button type="submit" loading={busy} className="w-full">
            Save Bed
          </Button>
        </form>
      </BottomSheet>

      {/* Reserve Sheet */}
      <BottomSheet
        open={actionSheet === "RESERVE"}
        onClose={() => setActionSheet(null)}
        title="Reserve Bed"
      >
        <form onSubmit={handleReserve} className="space-y-3.5">
          <InputField
            id="res-name"
            name="reservedForName"
            label="Prospective Tenant Name"
            placeholder="Full name"
            value={resName}
            onValueChange={setResName}
            required
          />
          <InputField
            id="res-phone"
            name="reservedForPhone"
            label="10-Digit Mobile"
            placeholder="e.g. 9876543210"
            maxLength={10}
            inputMode="numeric"
            value={resPhone}
            onValueChange={(v) => setResPhone(String(v).replace(/\D/g, "").slice(0, 10))}
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <NumberField
              id="res-adv"
              name="advanceAmountRupees"
              label="Advance Received (INR)"
              placeholder="e.g. 2000"
              min={0}
              step={500}
              value={resAdvance}
              onChange={(e) => setResAdvance(e.target.value)}
            />
            <DatePickerField
              id="res-date"
              name="expectedCheckInDate"
              label="Expected Check-in"
              value={resDate}
              onValueChange={setResDate}
              required
            />
          </div>
          <Button type="submit" loading={busy} className="w-full">
            Confirm Reservation
          </Button>
        </form>
      </BottomSheet>

      {/* 3-Step Onboarding Stepper Sheet */}
      <BottomSheet
        open={actionSheet === "ONBOARD"}
        onClose={() => setActionSheet(null)}
        title="Onboard Tenant"
        subtitle={
          selectedBed
            ? `Allocating ${selectedBed.buildingName ? `${selectedBed.buildingName} · ` : ""}Room ${selectedBed.roomNumber} (${selectedBed.roomType === "AC" ? "AC" : "Non-AC"}) · Bed ${selectedBed.bedNumber}`
            : ""
        }
      >
        {selectedBed && (
          <OnboardingStepperForm
            bed={selectedBed}
            busy={busy}
            actorRole={role}
            onSubmit={handleOnboardSubmit}
          />
        )}
      </BottomSheet>

      {/* Shift Room Sheet */}
      <BottomSheet
        open={actionSheet === "SHIFT"}
        onClose={() => setActionSheet(null)}
        title="Shift Tenant Room"
      >
        <form onSubmit={handleShift} className="space-y-3.5">
          <ComboboxField
            id="sh-bed"
            name="targetBedId"
            label="Destination Vacant Bed"
            value={shiftTargetBedId}
            onValueChange={(val) => {
              setShiftTargetBedId(val);
              const found = vacantBeds.find((b) => b._id === val);
              if (found) setShiftRent(String(found.baseRent / 100));
            }}
            items={vacantBeds.map((b) => ({
              value: b._id,
              label: `${b.buildingCode ? `[${b.buildingCode}] ` : ""}Room ${b.roomNumber} · Bed ${b.bedNumber} · ${b.roomType === "AC" ? "AC" : "Non-AC"} (${formatINR(b.baseRent)})`,
              keywords: [b.buildingName || "", b.buildingCode || "", b.roomNumber, b.bedNumber],
            }))}
            emptyText="No vacant beds available"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePickerField
              id="sh-date"
              name="effectiveDate"
              label="Effective Date"
              value={shiftDate}
              onValueChange={setShiftDate}
              required
            />
            <NumberField
              id="sh-rent"
              name="newMonthlyRentRupees"
              label="New Monthly Rent (INR)"
              placeholder="e.g. 8500"
              min={0}
              step={100}
              value={shiftRent}
              onChange={(e) => setShiftRent(e.target.value)}
            />
          </div>
          <InputField
            id="sh-reason"
            name="reason"
            label="Reason"
            placeholder="e.g. Moved to AC room / lower floor"
            value={shiftReason}
            onValueChange={setShiftReason}
          />
          <Button type="submit" loading={busy} disabled={!shiftTargetBedId} className="w-full">
            Confirm Room Shift
          </Button>
        </form>
      </BottomSheet>

      {/* Checkout Settlement Sheet */}
      <BottomSheet
        open={actionSheet === "CHECKOUT"}
        onClose={() => setActionSheet(null)}
        title="Checkout & Deposit Settlement"
        subtitle={selectedBed?.currentTenant?.name || ""}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setCheckoutConfirmOpen(true);
          }}
          className="space-y-3"
        >
          {coBaseData?.securityDepositPaise > 0 && (
            <div className="rounded-xl border border-warning/40 bg-warning-soft/70 p-3 text-xs">
              <p className="font-display text-sm font-bold text-foreground">
                Refundable Deposit On Hold: {formatINR(coBaseData.securityDepositPaise)}
              </p>
              <p className="mt-0.5 leading-relaxed text-foreground/90">
                Discuss dues and damages with the tenant first, then pay the net refund now or queue it under{" "}
                <strong>Deposits → Action Needed</strong> before releasing this bed.
              </p>
              {coBaseData.depositTerms && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Agreed terms: {coBaseData.depositTerms}
                </p>
              )}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePickerField
              id="co-date"
              name="checkoutDate"
              label="Checkout Date"
              value={coDate}
              onValueChange={setCoDate}
              required
            />
            {role === "OWNER" && (
              <NumberField
                id="co-adv"
                name="advanceAdjustmentRupees"
                label="Advance Adjustment (INR)"
                placeholder="0"
                min={0}
                value={coAdv}
                onChange={(e) => setCoAdv(e.target.value)}
              />
            )}
            <NumberField
              id="co-dmg"
              name="damagesRupees"
              label="Approved Damages (INR)"
              placeholder="0"
              min={0}
              value={coDamages}
              onChange={(e) => setCoDamages(e.target.value)}
            />
            <NumberField
              id="co-pen"
              name="noticePenaltyRupees"
              label="Notice Penalty (INR)"
              placeholder="0"
              min={0}
              value={coPenalty}
              onChange={(e) => setCoPenalty(e.target.value)}
            />
          </div>

          <div className="rounded-xl border border-border bg-background p-3.5 text-xs">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground">Live Settlement Preview</span>
              {coPreviewError && (
                <button
                  type="button"
                  onClick={() => loadCheckoutPreview(selectedBed?.currentTenant?._id)}
                  className="font-semibold text-primary hover:underline"
                >
                  Retry
                </button>
              )}
            </div>
            {coPreviewLoading ? (
              <p className="text-muted-foreground">Loading deposit &amp; open dues…</p>
            ) : coPreviewError ? (
              <p className="text-danger">{coPreviewError}</p>
            ) : checkoutPreview ? (
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Security Deposit Held</span>
                  <span className="tabular-nums font-semibold text-foreground">
                    +{formatINR(checkoutPreview.securityDeposit)}
                  </span>
                </div>
                {checkoutPreview.advanceAdjustment > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Advance Adjustment</span>
                    <span className="tabular-nums font-semibold text-success">
                      +{formatINR(checkoutPreview.advanceAdjustment)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Outstanding Rent Dues</span>
                  <span className="tabular-nums font-medium text-foreground">
                    −{formatINR(checkoutPreview.outstandingRent)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Electricity Dues</span>
                  <span className="tabular-nums font-medium text-foreground">
                    −{formatINR(checkoutPreview.electricityDues)}
                  </span>
                </div>
                {checkoutPreview.damages > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Approved Damages</span>
                    <span className="tabular-nums font-medium text-danger">
                      −{formatINR(checkoutPreview.damages)}
                    </span>
                  </div>
                )}
                {checkoutPreview.noticePenalty > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Notice Penalty</span>
                    <span className="tabular-nums font-medium text-danger">
                      −{formatINR(checkoutPreview.noticePenalty)}
                    </span>
                  </div>
                )}
                <div className="mt-1.5 flex items-center justify-between border-t border-border pt-2">
                  <span className="font-bold text-foreground">
                    {checkoutPreview.netRefund >= 0 ? "Net Refund Payable" : "Balance Receivable from Tenant"}
                  </span>
                  <span
                    className={`tabular-nums text-sm font-bold ${
                      checkoutPreview.netRefund >= 0 ? "text-success" : "text-danger"
                    }`}
                  >
                    {formatINR(Math.abs(checkoutPreview.netRefund))}
                  </span>
                </div>
                {checkoutPreview.netRefund < 0 && (
                  <p className="text-[11px] text-warning">
                    Deductions exceed deposit — open subscriptions will remain unclosed so arrears are preserved.
                  </p>
                )}
              </div>
            ) : null}
          </div>
          {checkoutPreview?.netRefund > 0 && (
            <div className="space-y-3 rounded-xl border border-border bg-background/60 p-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-foreground">
                  Deposit Refund Payout Status
                </span>
                <AppSegmentedControl
                  ariaLabel="Refund payout status"
                  value={coRefundPaidNow ? "NOW" : "LATER"}
                  onValueChange={(v) => setCoRefundPaidNow(v !== "LATER")}
                  className="w-full"
                  options={[
                    { value: "NOW", label: "Paid Refund Now" },
                    { value: "LATER", label: "Pay Later (Queue)" },
                  ]}
                />
              </div>
              {coRefundPaidNow && (
                <>
                  <RadioGroupField
                    label="Refund Mode"
                    name="coRefundMode"
                    value={coRefundMode}
                    onValueChange={setCoRefundMode}
                    options={[
                      { value: "UPI", label: "UPI" },
                      { value: "CASH", label: "Cash" },
                      { value: "BANK_TRANSFER", label: "Bank" },
                    ]}
                  />
                  <InputField
                    id="co-utr"
                    name="refundUtr"
                    label="Refund UTR / Reference (optional)"
                    placeholder="e.g. 12-digit UPI / bank UTR"
                    value={coUtr}
                    onValueChange={setCoUtr}
                  />
                </>
              )}
              {!coRefundPaidNow && (
                <p className="text-[11px] text-warning">
                  Bed will be released immediately and{" "}
                  <strong>{formatINR(checkoutPreview.netRefund)}</strong> will appear under{" "}
                  <strong>Owner → Deposits → Action Needed</strong> until you mark it paid.
                </p>
              )}
            </div>
          )}
          <InputField
            id="co-notes"
            name="notes"
            label="Settlement / Discussion Notes"
            placeholder="e.g. Keys handed over, room inspected OK"
            value={coNotes}
            onValueChange={setCoNotes}
          />
          <Button type="submit" variant="danger" loading={busy} className="w-full">
            Review &amp; Finalize Checkout
          </Button>
        </form>
      </BottomSheet>

      {/* In-Person PIN Reset */}
      <BottomSheet
        open={actionSheet === "PIN_RESET"}
        onClose={() => setActionSheet(null)}
        title="In-Person PIN Reset"
        subtitle={`Reset 4-digit PIN for ${selectedBed?.currentTenant?.name || ""}`}
      >
        <form onSubmit={handlePinReset} className="space-y-4">
          <PasswordField
            id="pin-reset-input"
            name="newPin"
            label="New 4-Digit PIN"
            placeholder="Enter 4-digit PIN"
            maxLength={4}
            inputMode="numeric"
            value={resetPinVal}
            onValueChange={(v) => setResetPinVal(String(v).replace(/\D/g, "").slice(0, 4))}
            required
          />
          <Button type="submit" loading={busy} className="w-full">
            Update PIN &amp; Revoke Sessions
          </Button>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel Bed Reservation?"
        message={`Release Room ${cancelTarget?.roomNumber || ""} Bed ${cancelTarget?.bedNumber || ""} back to VACANT status?`}
        confirmLabel="Cancel Reservation"
        variant="danger"
        loading={busy}
        onConfirm={() => handleCancelReservation(cancelTarget._id)}
      />

      <ConfirmDialog
        open={checkoutConfirmOpen}
        onClose={() => setCheckoutConfirmOpen(false)}
        title="Finalize Tenant Checkout?"
        message={`This will release Room ${selectedBed?.roomNumber || ""} Bed ${selectedBed?.bedNumber || ""}, close active stay, archive ${selectedBed?.currentTenant?.name || "tenant"}, and ${
          checkoutPreview
            ? checkoutPreview.netRefund >= 0
              ? `record a net deposit refund of ${formatINR(checkoutPreview.netRefund)} in the ledger.`
              : `leave ${formatINR(Math.abs(checkoutPreview.netRefund))} receivable due (open subscriptions preserved).`
            : "record the deposit settlement in the financial ledger."
        }`}
        confirmLabel="Finalize Checkout"
        variant="danger"
        loading={busy}
        onConfirm={executeCheckout}
      />

      <ConfirmDialog
        open={Boolean(deleteBedTarget)}
        onClose={() => setDeleteBedTarget(null)}
        title={deleteBedTarget ? `Delete Bed ${deleteBedTarget.bedNumber}?` : "Delete Bed"}
        message={
          deleteBedTarget
            ? `Permanently delete vacant Bed ${deleteBedTarget.bedNumber} from Room ${deleteBedTarget.roomNumber}?`
            : ""
        }
        confirmLabel="Delete Bed"
        variant="danger"
        loading={busy}
        onConfirm={handleDeleteBed}
      />

      <ConfirmDialog
        open={Boolean(deleteRoomTarget)}
        onClose={() => setDeleteRoomTarget(null)}
        title={deleteRoomTarget ? `Delete Room ${deleteRoomTarget.roomNumber}?` : "Delete Room"}
        message={
          deleteRoomTarget
            ? `Permanently delete Room ${deleteRoomTarget.roomNumber} and all its vacant beds? Blocked if any bed in this room is occupied or reserved.`
            : ""
        }
        confirmLabel="Delete Room"
        variant="danger"
        loading={busy}
        onConfirm={handleDeleteRoom}
      />

      <SoftDeleteAccountSheet
        account={deleteTenantTarget}
        open={Boolean(deleteTenantTarget)}
        onClose={() => setDeleteTenantTarget(null)}
        onGoToCheckout={(acc) => {
          const matchBed = beds.find((b) => String(b.currentTenant?._id) === String(acc._id));
          if (matchBed) {
            setSelectedBed(matchBed);
            setCoRefundPaidNow(true);
            setCoRefundMode("UPI");
            setActionSheet("CHECKOUT");
            loadCheckoutPreview(acc._id);
          }
        }}
        onDeleted={async () => {
          setSelectedBed(null);
          await loadBeds();
          onDataChange?.();
        }}
      />
    </div>
  );
}
