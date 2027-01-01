"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  Plus,
  Receipt,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/keyframery/badge";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  BottomSheet,
  Button,
  CheckboxField,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FileInputField,
  InputField,
  NumberField,
  SelectField,
  StatusPill,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import {
  FabButton,
  FeedSkeleton,
  GroupedList,
  HorizontalChipRail,
  MediaPreviewSheet,
  MonthStepper,
  PullToRefresh,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { formatDateDDMMMYYYY, formatFloorLabel, formatINR, getCurrentMonthIst } from "@/lib/clientFormat.js";
import { calculateRoomElectricity, SPIKE_HIGH_UNITS_THRESHOLD } from "@/lib/electricityCalc.js";

function computeDefaultBiMonthly(refMonth) {
  const [y, m] = String(refMonth || getCurrentMonthIst()).split("-").map(Number);
  const startM = m % 2 === 1 ? m : m - 1;
  const endM = startM + 1;
  return {
    start: `${y}-${String(startM).padStart(2, "0")}`,
    end: `${y}-${String(endM).padStart(2, "0")}`,
  };
}

export function ElectricityManager({ role = "OWNER" }) {
  const { showToast } = useToast();
  const isOwner = role === "OWNER";

  const [activeTab, setActiveTab] = useState("meters");
  const [billingMonth, setBillingMonth] = useState(getCurrentMonthIst());
  const [buildingFilter, setBuildingFilter] = useState("ALL");
  const [floorFilter, setFloorFilter] = useState("ALL");
  const [meterView, setMeterView] = useState("PENDING");
  const [expandedId, setExpandedId] = useState(null);

  // Shared state
  const [buildings, setBuildings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [previewMedia, setPreviewMedia] = useState(null);

  // AC Meter Readings
  const [readings, setReadings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [defaultRatePaise, setDefaultRatePaise] = useState(900);

  // Building Utility Bills (internal)
  const [utilityBills, setUtilityBills] = useState([]);
  const [utilitySummary, setUtilitySummary] = useState({
    totalBilledPaise: 0,
    paidPaise: 0,
    unpaidPaise: 0,
    acCollectedPaise: 0,
    netPgAbsorbedPaise: 0,
  });

  // AC Payments (Owner verifies)
  const [acPayments, setAcPayments] = useState([]);
  const [acPaySummary, setAcPaySummary] = useState({
    pendingCount: 0,
    pendingTotalPaise: 0,
    approvedTotalPaise: 0,
  });
  const [payFilter, setPayFilter] = useState("PENDING");

  // AC Meter Entry Sheet
  const [meterSheetOpen, setMeterSheetOpen] = useState(false);
  const [selectedRoomKey, setSelectedRoomKey] = useState("");
  const [entryMode, setEntryMode] = useState("METER_DIFF");
  const [previousReading, setPreviousReading] = useState("");
  const [currentReading, setCurrentReading] = useState("");
  const [directUnits, setDirectUnits] = useState("");
  const [ratePerUnitRupees, setRatePerUnitRupees] = useState("9");
  const [periodStart, setPeriodStart] = useState(() => computeDefaultBiMonthly(getCurrentMonthIst()).start);
  const [periodEnd, setPeriodEnd] = useState(() => computeDefaultBiMonthly(getCurrentMonthIst()).end);
  const [isMeterReset, setIsMeterReset] = useState(false);
  const [resetBaseReading, setResetBaseReading] = useState("0");
  const [meterPhoto, setMeterPhoto] = useState(null);
  const [notes, setNotes] = useState("");
  const [savingMeter, setSavingMeter] = useState(false);

  // Approve AC Reading Dialog
  const [approveReadingTarget, setApproveReadingTarget] = useState(null);
  const [approvingReading, setApprovingReading] = useState(false);

  // Building Utility Bill Sheet
  const [billSheetOpen, setBillSheetOpen] = useState(false);
  const [billBuildingId, setBillBuildingId] = useState("");
  const [billCycle, setBillCycle] = useState("BI_MONTHLY");
  const [billStart, setBillStart] = useState(() => computeDefaultBiMonthly(getCurrentMonthIst()).start);
  const [billEnd, setBillEnd] = useState(() => computeDefaultBiMonthly(getCurrentMonthIst()).end);
  const [billUnits, setBillUnits] = useState("");
  const [billAmountRupees, setBillAmountRupees] = useState("");
  const [billDueDate, setBillDueDate] = useState("");
  const [billStatus, setBillStatus] = useState("UNPAID");
  const [billRef, setBillRef] = useState("");
  const [billNotes, setBillNotes] = useState("");
  const [billPhoto, setBillPhoto] = useState(null);
  const [savingBill, setSavingBill] = useState(false);
  const [deleteBillTarget, setDeleteBillTarget] = useState(null);

  // Reject / Reverse AC Payment Sheet
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [reverseAcTarget, setReverseAcTarget] = useState(null);
  const [verifyingId, setVerifyingId] = useState(null);

  // Read ?tab=payments on initial load
  useEffect(() => {
    if (typeof window === "undefined") return;
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "payments" || t === "utility" || t === "meters") {
      setActiveTab(t);
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const qsB = buildingFilter !== "ALL" ? `&buildingId=${buildingFilter}` : "";
      const qsBOnly = buildingFilter !== "ALL" ? `?buildingId=${buildingFilter}` : "";
      const [meterRes, utilRes, payRes] = await Promise.all([
        apiFetch(`/api/electricity?billingMonth=${billingMonth}${qsB}`),
        apiFetch(`/api/utility-bills${qsBOnly}`),
        apiFetch(`/api/ac-bills${qsBOnly}`),
      ]);

      setReadings(meterRes.readings || []);
      setRooms(meterRes.rooms || []);
      setBuildings(meterRes.buildings || []);
      if (meterRes.ratePerUnitPaise !== null && meterRes.ratePerUnitPaise !== undefined) {
        setDefaultRatePaise(Number(meterRes.ratePerUnitPaise));
      }

      setUtilityBills(utilRes.bills || []);
      setUtilitySummary(
        utilRes.summary || {
          totalBilledPaise: 0,
          paidPaise: 0,
          unpaidPaise: 0,
          acCollectedPaise: 0,
          netPgAbsorbedPaise: 0,
        }
      );

      setAcPayments(payRes.payments || []);
      setAcPaySummary(
        payRes.summary || { pendingCount: 0, pendingTotalPaise: 0, approvedTotalPaise: 0 }
      );

      if (utilRes.buildings?.[0]) {
        setBillBuildingId((prev) => prev || utilRes.buildings[0]._id);
      }
    } catch (err) {
      setLoadError(err.message || "Could not load electricity data.");
    } finally {
      setLoading(false);
    }
  }, [billingMonth, buildingFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const floorOptions = useMemo(() => {
    const set = new Set(rooms.map((rm) => rm.floor).filter((f) => f !== undefined && f !== null));
    return Array.from(set).sort((a, b) => Number(a) - Number(b));
  }, [rooms]);

  const roomByKey = useMemo(() => {
    const m = new Map();
    for (const rm of rooms) m.set(String(rm.roomId || rm.roomNumber), rm);
    return m;
  }, [rooms]);

  const recordedRoomIdSet = useMemo(
    () => new Set(readings.map((r) => String(r.roomId || r.roomNumber))),
    [readings]
  );

  const visibleRooms = useMemo(
    () =>
      floorFilter === "ALL"
        ? rooms
        : rooms.filter((rm) => String(rm.floor) === String(floorFilter)),
    [rooms, floorFilter]
  );

  const pendingRooms = useMemo(
    () => visibleRooms.filter((rm) => !recordedRoomIdSet.has(String(rm.roomId || rm.roomNumber))),
    [visibleRooms, recordedRoomIdSet]
  );

  const visibleReadings = useMemo(() => {
    const base =
      floorFilter === "ALL"
        ? readings
        : readings.filter((r) => {
            const rm = roomByKey.get(String(r.roomId || r.roomNumber));
            return !rm || String(rm.floor) === String(floorFilter);
          });
    if (meterView === "APPROVAL") {
      return base.filter((r) => ["PENDING_APPROVAL", "FLAGGED", "RECORDED"].includes(r.status));
    }
    return base;
  }, [readings, floorFilter, roomByKey, meterView]);

  const pendingApprovalCount = useMemo(
    () => readings.filter((r) => ["PENDING_APPROVAL", "FLAGGED", "RECORDED"].includes(r.status)).length,
    [readings]
  );

  const selectedRoom = useMemo(
    () => rooms.find((rm) => rm._id === selectedRoomKey) || null,
    [rooms, selectedRoomKey]
  );

  const openMeterSheet = (rm = null) => {
    const target = rm || pendingRooms[0] || rooms[0] || null;
    if (target) {
      setSelectedRoomKey(target._id);
      setPreviousReading(String(target.lastMeterReading || 0));
      const rateP = target.ratePerUnitPaise ?? defaultRatePaise ?? 900;
      setRatePerUnitRupees(String(Number(rateP) / 100));
      if (target.defaultPeriod) {
        setPeriodStart(target.defaultPeriod.periodStart);
        setPeriodEnd(target.defaultPeriod.periodEnd);
      } else {
        const dp = computeDefaultBiMonthly(billingMonth);
        setPeriodStart(dp.start);
        setPeriodEnd(dp.end);
      }
    }
    setEntryMode("METER_DIFF");
    setCurrentReading("");
    setDirectUnits("");
    setIsMeterReset(false);
    setResetBaseReading("0");
    setMeterPhoto(null);
    setNotes("");
    setMeterSheetOpen(true);
  };

  const openBillSheet = () => {
    const b = buildings.find((x) => x._id === (buildingFilter !== "ALL" ? buildingFilter : billBuildingId)) || buildings[0];
    if (b) {
      setBillBuildingId(b._id);
      const cyc = b.utilityBillingCycle || "BI_MONTHLY";
      setBillCycle(cyc);
      if (b.defaultPeriod) {
        setBillStart(b.defaultPeriod.periodStart);
        setBillEnd(b.defaultPeriod.periodEnd);
      }
    }
    setBillUnits("");
    setBillAmountRupees("");
    setBillDueDate("");
    setBillStatus("UNPAID");
    setBillRef("");
    setBillNotes("");
    setBillPhoto(null);
    setBillSheetOpen(true);
  };

  const estimatePreview = useMemo(() => {
    const ratePaise = Math.round(Number(ratePerUnitRupees || 0) * 100);
    if (!Number.isFinite(ratePaise) || ratePaise < 0) return null;

    if (entryMode === "DIRECT_UNITS") {
      if (directUnits === "") return null;
      const units = Number(directUnits);
      if (!Number.isFinite(units) || units < 0) return null;
      const totalBillPaise = Math.round(units * ratePaise);
      const isSuspicious = units > SPIKE_HIGH_UNITS_THRESHOLD;
      return {
        unitsConsumed: units,
        totalBillPaise,
        ratePerUnitPaise: ratePaise,
        isSuspicious,
        suspiciousReason: isSuspicious ? `Above ${SPIKE_HIGH_UNITS_THRESHOLD}-unit threshold` : "",
      };
    }

    if (currentReading === "" || previousReading === "") return null;
    try {
      return calculateRoomElectricity({
        previousReading: Number(previousReading),
        currentReading: Number(currentReading),
        isMeterReset,
        resetBaseReading: Number(resetBaseReading || 0),
        freeUnits: 0,
        ratePerUnitPaise: ratePaise,
      });
    } catch {
      return null;
    }
  }, [entryMode, directUnits, previousReading, currentReading, isMeterReset, resetBaseReading, ratePerUnitRupees]);

  const handleSaveMeter = async (approveImmediately = false) => {
    if (!selectedRoom) {
      showToast("Please select an AC room.", "error");
      return;
    }
    if (entryMode === "METER_DIFF" && currentReading === "") {
      showToast("Enter the current meter reading.", "error");
      return;
    }
    if (entryMode === "DIRECT_UNITS" && directUnits === "") {
      showToast("Enter units consumed.", "error");
      return;
    }
    if (ratePerUnitRupees === "" || Number(ratePerUnitRupees) < 0) {
      showToast("Enter a valid rate per unit (₹).", "error");
      return;
    }

    setSavingMeter(true);
    try {
      const fd = new FormData();
      if (selectedRoom.roomId) fd.append("roomId", selectedRoom.roomId);
      if (selectedRoom.buildingId) fd.append("buildingId", selectedRoom.buildingId);
      fd.append("roomNumber", selectedRoom.roomNumber);
      fd.append("billingMonth", billingMonth);
      fd.append("periodStart", periodStart);
      fd.append("periodEnd", periodEnd >= periodStart ? periodEnd : periodStart);
      fd.append("entryMode", entryMode);
      fd.append("ratePerUnitRupees", String(Number(ratePerUnitRupees)));
      if (entryMode === "DIRECT_UNITS") {
        fd.append("unitsConsumed", String(Number(directUnits)));
      } else {
        if (isOwner && previousReading !== "") fd.append("previousReading", String(Number(previousReading)));
        fd.append("currentReading", String(Number(currentReading)));
        fd.append("isMeterReset", String(isMeterReset));
        fd.append("resetBaseReading", String(Number(resetBaseReading || 0)));
      }
      if (isOwner && approveImmediately) fd.append("approveImmediately", "true");
      if (notes.trim()) fd.append("notes", notes.trim());
      if (meterPhoto) fd.append("meterPhoto", meterPhoto);

      const res = await apiFetch("/api/electricity", { method: "POST", body: fd });
      showToast(res?.reading?.status === "SENT" ? "AC bill sent & tenants notified" : "AC reading saved for Owner approval");
      setMeterSheetOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSavingMeter(false);
    }
  };

  const handleApproveReading = async () => {
    if (!approveReadingTarget) return;
    setApprovingReading(true);
    try {
      await apiFetch(`/api/electricity/${approveReadingTarget._id}/approve`, { method: "POST" });
      showToast("Approved & tenants notified");
      setApproveReadingTarget(null);
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setApprovingReading(false);
    }
  };

  const handleSaveBill = async (e) => {
    e.preventDefault();
    if (!billBuildingId || !billAmountRupees || Number(billAmountRupees) < 1) {
      showToast("Select a building and enter a valid bill amount.", "error");
      return;
    }
    setSavingBill(true);
    try {
      const fd = new FormData();
      fd.append("buildingId", billBuildingId);
      fd.append("billingCycle", billCycle);
      fd.append("periodStart", billStart);
      fd.append("periodEnd", billEnd >= billStart ? billEnd : billStart);
      if (billUnits !== "") fd.append("totalUnits", String(Number(billUnits)));
      fd.append("billAmountRupees", String(Number(billAmountRupees)));
      if (billDueDate) fd.append("dueDate", billDueDate);
      fd.append("status", billStatus);
      if (billRef.trim()) fd.append("paymentRef", billRef.trim());
      if (billNotes.trim()) fd.append("notes", billNotes.trim());
      if (billPhoto) fd.append("billPhoto", billPhoto);

      await apiFetch("/api/utility-bills", { method: "POST", body: fd });
      showToast("Building electricity bill recorded");
      setBillSheetOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSavingBill(false);
    }
  };

  const handleToggleBillPaid = async (bill) => {
    const nextStatus = bill.status === "PAID" ? "UNPAID" : "PAID";
    try {
      await apiFetch(`/api/utility-bills/${bill._id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      showToast(nextStatus === "PAID" ? "Marked bill as Paid" : "Marked bill as Unpaid");
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleDeleteBill = async () => {
    if (!deleteBillTarget) return;
    try {
      await apiFetch(`/api/utility-bills/${deleteBillTarget._id}`, { method: "DELETE" });
      showToast("Utility bill deleted");
      setDeleteBillTarget(null);
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleVerifyAcPayment = async (paymentId, decision, rejectionReason = "") => {
    setVerifyingId(paymentId);
    try {
      await apiFetch(`/api/ac-bills/payments/${paymentId}/verify`, {
        method: "POST",
        body: { decision, rejectionReason },
      });
      showToast(decision === "APPROVE" ? "AC payment approved & ledger updated" : "AC payment rejected");
      setRejectTarget(null);
      setRejectReason("");
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setVerifyingId(null);
    }
  };

  const handleReverseAcPayment = async (paymentId, reason) => {
    setVerifyingId(paymentId);
    try {
      await apiFetch(`/api/ac-bills/payments/${paymentId}/reverse`, {
        method: "POST",
        body: { reason },
      });
      showToast("AC payment reversed & shares unlocked");
      setReverseAcTarget(null);
      setRejectReason("");
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDirectPayAc = async (reading, targetAlloc = null) => {
    try {
      await apiFetch(`/api/ac-bills/${reading._id}/direct-pay`, {
        method: "POST",
        body: targetAlloc
          ? { paymentScope: "SELF", tenantId: String(targetAlloc.tenantId), paymentMode: "CASH" }
          : { paymentScope: "ALL_ROOMMATES", paymentMode: "CASH" },
      });
      showToast(
        targetAlloc
          ? `Marked ${targetAlloc.tenantName}'s AC share paid (Cash)`
          : "Marked remaining AC shares paid (Cash)"
      );
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const filteredAcPayments = useMemo(() => {
    if (payFilter === "ALL") return acPayments;
    return acPayments.filter((p) => p.status === payFilter);
  }, [acPayments, payFilter]);

  const tenantSplitPreview =
    estimatePreview && selectedRoom && selectedRoom.occupiedCount > 0
      ? Math.round(estimatePreview.totalBillPaise / selectedRoom.occupiedCount)
      : null;

  return (
    <PullToRefresh onRefresh={loadAll}>
      <div className="space-y-4">
        <PageHeader
          title="Electricity & AC Bills"
          description="Track building utility bills internally and collect AC room bills from tenants."
          actions={
            activeTab === "utility" ? (
              <Button size="sm" onClick={openBillSheet}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Log Building Bill
              </Button>
            ) : activeTab === "meters" ? (
              <Button size="sm" onClick={() => openMeterSheet(null)} disabled={rooms.length === 0}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Log AC Reading
              </Button>
            ) : null
          }
        />

        {/* Top 3-Tab Switcher */}
        <HorizontalChipRail
          ariaLabel="Electricity sections"
          options={[
            {
              value: "meters",
              label: "AC Room Meters",
              count: pendingApprovalCount > 0 ? pendingApprovalCount : undefined,
            },
            {
              value: "utility",
              label: "Building Bills (Internal)",
              count: utilityBills.filter((b) => b.status === "UNPAID").length || undefined,
            },
            {
              value: "payments",
              label: isOwner ? "AC Payments" : "Payment Status",
              count: acPaySummary.pendingCount || undefined,
            },
          ]}
          value={activeTab}
          onChange={setActiveTab}
        />

        {/* Building Filter */}
        {buildings.length > 1 ? (
          <HorizontalChipRail
            ariaLabel="Filter by building"
            options={[
              { value: "ALL", label: "All Buildings" },
              ...buildings.map((b) => ({ value: b._id, label: b.name })),
            ]}
            value={buildingFilter}
            onChange={(val) => {
              setBuildingFilter(val);
              setFloorFilter("ALL");
            }}
          />
        ) : null}

        {loading ? (
          <FeedSkeleton count={4} />
        ) : loadError ? (
          <ErrorState message={loadError} onRetry={loadAll} />
        ) : activeTab === "meters" ? (
          /* ===================== TAB 1: AC ROOM METERS ===================== */
          <div className="space-y-3">
            <MonthStepper value={billingMonth} onChange={setBillingMonth} />

            {floorOptions.length > 1 ? (
              <HorizontalChipRail
                ariaLabel="Filter by floor"
                options={[
                  { value: "ALL", label: "All Floors" },
                  ...floorOptions.map((f) => ({ value: String(f), label: formatFloorLabel(f) })),
                ]}
                value={floorFilter}
                onChange={setFloorFilter}
              />
            ) : null}

            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border/70 bg-muted/70 p-1">
              {[
                { key: "PENDING", label: `Pending (${pendingRooms.length})` },
                { key: "APPROVAL", label: `Review (${pendingApprovalCount})` },
                { key: "ALL", label: `All (${readings.length})` },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setMeterView(t.key)}
                  className={`tap-press min-h-[36px] rounded-xl text-xs font-bold transition ${
                    meterView === t.key
                      ? "bg-surface text-foreground shadow-sm ring-1 ring-border/70"
                      : "text-muted-foreground"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {meterView === "PENDING" ? (
              pendingRooms.length === 0 ? (
                <EmptyState
                  icon={Zap}
                  title={rooms.length === 0 ? "No AC rooms found" : "All AC rooms logged!"}
                  description={
                    rooms.length === 0
                      ? "Only rooms marked as AC appear here for tenant electricity billing."
                      : `Every AC room has a reading logged for ${billingMonth}.`
                  }
                />
              ) : (
                <GroupedList>
                  {pendingRooms.map((rm) => (
                    <div
                      key={rm._id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground">
                          Room {rm.roomNumber}{" "}
                          <span className="text-xs font-medium text-muted-foreground">
                            · AC
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {rm.buildingName ? `${rm.buildingName} · ` : ""}
                          {rm.occupiedCount} tenant{rm.occupiedCount === 1 ? "" : "s"} · Last:{" "}
                          {rm.lastMeterReading}
                        </p>
                      </div>
                      <Button size="sm" onClick={() => openMeterSheet(rm)}>
                        Log Reading
                      </Button>
                    </div>
                  ))}
                </GroupedList>
              )
            ) : visibleReadings.length === 0 ? (
              <EmptyState
                icon={Zap}
                title="No AC readings here"
                description={
                  meterView === "APPROVAL"
                    ? "No readings waiting for Owner approval."
                    : `No AC room readings logged for ${billingMonth}.`
                }
              />
            ) : (
              <div className="space-y-2.5">
                {visibleReadings.map((r) => {
                  const isOpen = expandedId === r._id;
                  const needsApproval = ["PENDING_APPROVAL", "FLAGGED", "RECORDED"].includes(r.status);
                  const paidCount = (r.allocations || []).filter((a) => a.status === "PAID").length;
                  return (
                    <div
                      key={r._id}
                      className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : r._id)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-foreground">
                              Room {r.roomNumber}
                            </p>
                            <StatusPill status={r.status} />
                            {r.isSuspicious ? (
                              <Badge variant="danger" className="text-[10px]">
                                <AlertTriangle className="mr-1 h-3 w-3" />
                                Flagged
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {r.periodLabel || r.billingMonth} · {r.unitsConsumed} units @{" "}
                            {formatINR(r.ratePerUnitPaise)}/unit
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right">
                            <p className="tabular-nums text-sm font-bold text-foreground">
                              {formatINR(r.totalBillPaise)}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {r.allocations?.length
                                ? `${paidCount}/${r.allocations.length} paid`
                                : "0 tenants"}
                            </p>
                          </div>
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </div>
                      </button>

                      {isOpen ? (
                        <div className="space-y-3 border-t border-border/70 bg-muted/30 px-4 py-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                            <span>
                              {r.entryMode === "DIRECT_UNITS"
                                ? `Direct entry: ${r.unitsConsumed} units`
                                : `Meter: ${r.previousReading} → ${r.currentReading} (${r.unitsConsumed} units)`}
                            </span>
                            {r.hasPhoto ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewMedia({
                                    url: r.photoUrl,
                                    title: `Room ${r.roomNumber} Meter Photo`,
                                  })
                                }
                                className="inline-flex items-center gap-1 font-semibold text-primary underline"
                              >
                                <Camera className="h-3.5 w-3.5" />
                                View Meter Photo
                              </button>
                            ) : null}
                          </div>

                          {r.suspiciousReason ? (
                            <p className="rounded-xl bg-danger-soft px-3 py-2 font-medium text-danger">
                              {r.suspiciousReason}
                            </p>
                          ) : null}

                          {r.allocations?.length > 0 ? (
                            <div className="space-y-1.5">
                              <p className="font-semibold text-foreground">
                                Equal Split ({r.allocations.length} roommates)
                              </p>
                              {r.allocations.map((a) => (
                                <div
                                  key={String(a.tenantId)}
                                  className="flex items-center justify-between rounded-xl bg-surface px-3 py-2 ring-1 ring-border/60"
                                >
                                  <div>
                                    <p className="font-semibold text-foreground">
                                      {a.tenantName} · Bed {a.bedNumber}
                                    </p>
                                    {a.paidByTenantName && a.status === "PAID" ? (
                                      <p className="text-[11px] text-success">
                                        Paid by {a.paidByTenantName}
                                      </p>
                                    ) : a.status === "PENDING_VERIFICATION" ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveTab("payments");
                                          setPayFilter("PENDING");
                                        }}
                                        className="text-[11px] font-semibold text-info underline"
                                      >
                                        Proof submitted — Review in AC Payments
                                      </button>
                                    ) : null}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="tabular-nums font-bold">
                                      {formatINR(a.amountPaise)}
                                    </span>
                                    <StatusPill status={a.status || "UNPAID"} />
                                    {isOwner &&
                                    ["SENT", "PARTIALLY_PAID"].includes(r.status) &&
                                    (a.status || "UNPAID") === "UNPAID" ? (
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => handleDirectPayAc(r, a)}
                                        className="min-h-[28px] px-2 text-[10px]"
                                      >
                                        Mark Paid
                                      </Button>
                                    ) : null}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-muted-foreground">
                              No active tenants were living in this room when recorded.
                            </p>
                          )}

                          {needsApproval && isOwner ? (
                            <Button
                              size="sm"
                              onClick={() => setApproveReadingTarget(r)}
                              className="w-full"
                            >
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              Approve & Notify {r.allocations?.length || 0} Tenant(s)
                            </Button>
                          ) : needsApproval ? (
                            <p className="rounded-xl bg-warning-soft px-3 py-2 font-medium text-warning">
                              Waiting for Owner approval before tenants are notified.
                            </p>
                          ) : isOwner && ["SENT", "PARTIALLY_PAID"].includes(r.status) ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleDirectPayAc(r)}
                              className="w-full"
                            >
                              Mark Unpaid Shares Paid (Cash)
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === "utility" ? (
          /* ===================== TAB 2: BUILDING UTILITY BILLS (INTERNAL) ===================== */
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: "Total Main Bills", value: formatINR(utilitySummary.totalBilledPaise) },
                { label: "Unpaid Bills", value: formatINR(utilitySummary.unpaidPaise), tone: utilitySummary.unpaidPaise > 0 ? "text-danger" : "" },
                { label: "AC Collected", value: formatINR(utilitySummary.acCollectedPaise), tone: "text-success" },
                { label: "PG Absorbed", value: formatINR(utilitySummary.netPgAbsorbedPaise) },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-border bg-surface p-3 shadow-sm"
                >
                  <p className="text-[11px] font-medium text-muted-foreground">{stat.label}</p>
                  <p className={`mt-1 tabular-nums text-base font-bold ${stat.tone || "text-foreground"}`}>
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              Internal tracking only — main building electricity bills are never shown or billed to tenants.
            </p>

            {utilityBills.length === 0 ? (
              <EmptyState
                icon={Building2}
                title="No building electricity bills yet"
                description="Log your 2-month (or monthly) DISCOM bill for each building to track costs."
                actionLabel="Log Building Bill"
                onAction={openBillSheet}
              />
            ) : (
              <div className="space-y-2.5">
                {utilityBills.map((b) => (
                  <div
                    key={b._id}
                    className="space-y-2 rounded-2xl border border-border bg-surface p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-foreground">{b.buildingName}</p>
                          <StatusPill status={b.status} />
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {b.periodLabel} ({b.billingCycle === "BI_MONTHLY" ? "2 months" : "1 month"})
                          {b.totalUnits ? ` · ${b.totalUnits} units` : ""}
                        </p>
                      </div>
                      <p className="tabular-nums text-base font-bold text-foreground">
                        {formatINR(b.billAmountPaise)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      {b.dueDate ? <span>Due: {formatDateDDMMMYYYY(b.dueDate)}</span> : null}
                      {b.paymentRef ? <span>Ref: {b.paymentRef}</span> : null}
                      {b.hasPhoto ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewMedia({
                              url: b.photoUrl,
                              title: `${b.buildingName} — ${b.periodLabel} Bill`,
                            })
                          }
                          className="inline-flex items-center gap-1 font-semibold text-primary underline"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Bill
                        </button>
                      ) : null}
                    </div>

                    {b.notes ? <p className="text-xs text-muted-foreground">{b.notes}</p> : null}

                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        variant={b.status === "PAID" ? "secondary" : "primary"}
                        onClick={() => handleToggleBillPaid(b)}
                      >
                        {b.status === "PAID" ? "Mark Unpaid" : "Mark Paid"}
                      </Button>
                      {isOwner ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteBillTarget(b)}
                          aria-label="Delete bill"
                        >
                          <Trash2 className="h-4 w-4 text-danger" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* ===================== TAB 3: AC PAYMENTS & APPROVALS ===================== */
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-border bg-surface p-3 shadow-sm">
                <p className="text-[11px] font-medium text-muted-foreground">Pending Approval</p>
                <p className="mt-1 tabular-nums text-base font-bold text-warning">
                  {acPaySummary.pendingCount} ({formatINR(acPaySummary.pendingTotalPaise)})
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface p-3 shadow-sm">
                <p className="text-[11px] font-medium text-muted-foreground">Total Approved</p>
                <p className="mt-1 tabular-nums text-base font-bold text-success">
                  {formatINR(acPaySummary.approvedTotalPaise)}
                </p>
              </div>
            </div>

            {!isOwner ? (
              <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                AC bill payment screenshots and approvals are handled exclusively by the PG Owner.
              </p>
            ) : null}

            <HorizontalChipRail
              ariaLabel="Filter AC payments"
              options={[
                { value: "PENDING", label: "Pending", count: acPaySummary.pendingCount || undefined },
                { value: "APPROVED", label: "Approved" },
                { value: "REJECTED", label: "Rejected" },
                { value: "ALL", label: "All History" },
              ]}
              value={payFilter}
              onChange={setPayFilter}
            />

            {filteredAcPayments.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title="No AC payments found"
                description="Tenant AC bill payment proofs will appear here for Owner approval."
              />
            ) : (
              <div className="space-y-2.5">
                {filteredAcPayments.map((p) => (
                  <div
                    key={p._id}
                    className="space-y-2 rounded-2xl border border-border bg-surface p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-foreground">
                            {p.payerTenantName} · Room {p.roomNumber}
                          </p>
                          <StatusPill status={p.status} />
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {p.periodLabel} ·{" "}
                          {p.paymentScope === "ALL_ROOMMATES"
                            ? `Paid for ${p.coveredShares?.length || 1} roommate(s)`
                            : "Own share only"}
                        </p>
                      </div>
                      <p className="tabular-nums text-base font-bold text-foreground">
                        {formatINR(p.amountPaidPaise)}
                      </p>
                    </div>

                    {p.coveredShares?.length > 1 ? (
                      <p className="text-xs text-muted-foreground">
                        Covers: {p.coveredShares.map((s) => `${s.tenantName} (${formatINR(s.amountPaise)})`).join(", ")}
                      </p>
                    ) : (
                      <p className="text-[11px] font-medium text-muted-foreground">
                        Individual share payment — check AC Room Meters tab for other roommates&apos; status.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span>{formatDateDDMMMYYYY(p.createdAt)}</span>
                      {p.utrNumber ? <span className="font-mono">UTR: {p.utrNumber}</span> : null}
                      {p.receiptNumber && isOwner ? (
                        <a
                          href={`/api/ac-bills/payments/${p._id}/receipt`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-success underline"
                        >
                          Receipt: {p.receiptNumber}
                        </a>
                      ) : p.receiptNumber ? (
                        <span className="font-semibold text-success">Receipt: {p.receiptNumber}</span>
                      ) : null}
                      {p.hasProofFile ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewMedia({
                              url: p.proofUrl,
                              title: `${p.payerTenantName} — AC Payment Proof`,
                            })
                          }
                          className="inline-flex items-center gap-1 font-semibold text-primary underline"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Screenshot
                        </button>
                      ) : null}
                    </div>

                    {p.rejectionReason ? (
                      <p className="rounded-xl bg-danger-soft px-3 py-1.5 text-xs text-danger">
                        Reason: {p.rejectionReason}
                      </p>
                    ) : null}

                    {isOwner && p.status === "APPROVED" ? (
                      <div className="pt-1">
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={verifyingId === p._id}
                          onClick={() => {
                            setReverseAcTarget(p);
                            setRejectReason("");
                          }}
                        >
                          Reverse Payment
                        </Button>
                      </div>
                    ) : null}

                    {isOwner && p.status === "PENDING" ? (
                      <div className="flex gap-2 pt-1">
                        <Button
                          size="sm"
                          loading={verifyingId === p._id}
                          onClick={() => handleVerifyAcPayment(p._id, "APPROVE")}
                          className="flex-1"
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={verifyingId === p._id}
                          onClick={() => {
                            setRejectTarget(p);
                            setRejectReason("");
                          }}
                          className="flex-1"
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Reject
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* FAB on mobile */}
        {activeTab === "meters" && rooms.length > 0 ? (
          <FabButton label="Log AC reading" icon={Plus} onClick={() => openMeterSheet(null)} />
        ) : activeTab === "utility" ? (
          <FabButton label="Log building bill" icon={Plus} onClick={openBillSheet} />
        ) : null}

        {/* ============= AC METER READING SHEET ============= */}
        <BottomSheet
          open={meterSheetOpen}
          onClose={() => !savingMeter && setMeterSheetOpen(false)}
          title="Log AC Room Meter Reading"
          subtitle="Only AC rooms are billed. Split equally among currently living roommates."
        >
          <div className="space-y-3">
            <SelectField
              id="ac-room"
              label="AC Room"
              value={selectedRoomKey}
              onValueChange={(val) => {
                setSelectedRoomKey(val);
                const rm = rooms.find((x) => x._id === val);
                if (rm) {
                  setPreviousReading(String(rm.lastMeterReading || 0));
                  const rp = rm.ratePerUnitPaise ?? defaultRatePaise ?? 900;
                  setRatePerUnitRupees(String(Number(rp) / 100));
                }
              }}
              items={rooms.map((rm) => ({
                value: rm._id,
                label: `Room ${rm.roomNumber}${rm.buildingName ? ` (${rm.buildingName})` : ""} · ${rm.occupiedCount} tenant(s)`,
              }))}
            />

            <div className="grid grid-cols-2 gap-3">
              <InputField
                id="ac-pstart"
                type="month"
                label="Period Start"
                value={periodStart}
                onValueChange={setPeriodStart}
              />
              <InputField
                id="ac-pend"
                type="month"
                label="Period End"
                value={periodEnd}
                onValueChange={setPeriodEnd}
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border/70 bg-muted/70 p-1">
              {[
                { key: "METER_DIFF", label: "Previous → Current" },
                { key: "DIRECT_UNITS", label: "Enter Units Directly" },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setEntryMode(m.key)}
                  className={`tap-press min-h-[36px] rounded-xl text-xs font-bold transition ${
                    entryMode === m.key
                      ? "bg-surface text-foreground shadow-sm ring-1 ring-border/70"
                      : "text-muted-foreground"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {entryMode === "METER_DIFF" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <NumberField
                    id="ac-prev"
                    label="Previous Reading"
                    placeholder="e.g. 1200"
                    min={0}
                    disabled={!isOwner}
                    value={previousReading}
                    onChange={(e) => setPreviousReading(e.target.value)}
                  />
                  <NumberField
                    id="ac-curr"
                    label="Current Reading"
                    placeholder="e.g. 1350"
                    min={0}
                    required
                    value={currentReading}
                    onChange={(e) => setCurrentReading(e.target.value)}
                  />
                </div>
                <CheckboxField
                  id="ac-reset"
                  label="Meter was replaced / reset"
                  checked={isMeterReset}
                  onCheckedChange={setIsMeterReset}
                />
                {isMeterReset ? (
                  <NumberField
                    id="ac-reset-base"
                    label="Old Meter Final Reading"
                    placeholder="Final kWh before reset"
                    min={0}
                    value={resetBaseReading}
                    onChange={(e) => setResetBaseReading(e.target.value)}
                  />
                ) : null}
              </div>
            ) : (
              <NumberField
                id="ac-direct-units"
                label="Units Used (kWh)"
                placeholder="e.g. 120"
                min={0}
                step={0.1}
                required
                value={directUnits}
                onChange={(e) => setDirectUnits(e.target.value)}
              />
            )}

            <NumberField
              id="ac-rate"
              label="Rate per Unit (₹ / unit)"
              placeholder="e.g. 9"
              min={0}
              step={0.5}
              required
              value={ratePerUnitRupees}
              onChange={(e) => setRatePerUnitRupees(e.target.value)}
            />

            <FileInputField
              id="ac-photo"
              label="Meter Photo (Optional)"
              accept="image/jpeg,image/png,image/webp"
              onFileChange={setMeterPhoto}
            />

            <InputField
              id="ac-notes"
              label="Notes (optional)"
              value={notes}
              onValueChange={setNotes}
              placeholder="e.g., Sub-meter checked on 1st"
            />

            {estimatePreview ? (
              <div className="space-y-1 rounded-2xl border border-border bg-muted/50 p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Units Used</span>
                  <span className="tabular-nums font-bold">{estimatePreview.unitsConsumed} units</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Room Total Bill</span>
                  <span className="tabular-nums text-sm font-bold text-foreground">
                    {formatINR(estimatePreview.totalBillPaise)}
                  </span>
                </div>
                {tenantSplitPreview !== null ? (
                  <div className="flex justify-between border-t border-border/60 pt-1">
                    <span className="text-muted-foreground">
                      Per Tenant ({selectedRoom.occupiedCount} living)
                    </span>
                    <span className="tabular-nums font-bold text-primary">
                      ~{formatINR(tenantSplitPreview)} each
                    </span>
                  </div>
                ) : (
                  <p className="pt-1 text-warning">
                    No active tenants currently living in this room.
                  </p>
                )}
                {estimatePreview.isSuspicious ? (
                  <p className="pt-1 font-medium text-danger">
                    ⚠ Will be flagged for Owner review: {estimatePreview.suspiciousReason}
                  </p>
                ) : null}
              </div>
            ) : null}

            <SheetFooterBar>
              <Button variant="secondary" disabled={savingMeter} onClick={() => setMeterSheetOpen(false)}>
                Cancel
              </Button>
              {isOwner && !estimatePreview?.isSuspicious ? (
                <Button loading={savingMeter} onClick={() => handleSaveMeter(true)} className="flex-1">
                  Save & Notify Tenants
                </Button>
              ) : (
                <Button loading={savingMeter} onClick={() => handleSaveMeter(false)} className="flex-1">
                  {isOwner ? "Save for Review" : "Submit for Owner Approval"}
                </Button>
              )}
            </SheetFooterBar>
          </div>
        </BottomSheet>

        {/* ============= BUILDING UTILITY BILL SHEET ============= */}
        <BottomSheet
          open={billSheetOpen}
          onClose={() => !savingBill && setBillSheetOpen(false)}
          title="Log Building Electricity Bill"
          subtitle="Internal Owner & Warden record only — never sent to tenants."
        >
          <form onSubmit={handleSaveBill} className="space-y-3">
            <SelectField
              id="util-bld"
              label="Building"
              value={billBuildingId}
              onValueChange={(val) => {
                setBillBuildingId(val);
                const b = buildings.find((x) => x._id === val);
                if (b) {
                  setBillCycle(b.utilityBillingCycle || "BI_MONTHLY");
                  if (b.defaultPeriod) {
                    setBillStart(b.defaultPeriod.periodStart);
                    setBillEnd(b.defaultPeriod.periodEnd);
                  }
                }
              }}
              items={buildings.map((b) => ({ value: b._id, label: b.name }))}
            />

            <SelectField
              id="util-cycle"
              label="Billing Cycle"
              value={billCycle}
              onValueChange={setBillCycle}
              items={[
                { value: "BI_MONTHLY", label: "Bi-monthly (2 months)" },
                { value: "MONTHLY", label: "Monthly (1 month)" },
              ]}
            />

            <div className="grid grid-cols-2 gap-3">
              <InputField
                id="util-start"
                type="month"
                label="Start Month"
                value={billStart}
                onValueChange={(v) => {
                  setBillStart(v);
                  if (billCycle === "MONTHLY") setBillEnd(v);
                }}
              />
              <InputField
                id="util-end"
                type="month"
                label="End Month"
                value={billEnd}
                onValueChange={setBillEnd}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <NumberField
                id="util-amt"
                label="Bill Amount (₹)"
                placeholder="e.g. 18500"
                min={1}
                required
                value={billAmountRupees}
                onChange={(e) => setBillAmountRupees(e.target.value)}
              />
              <NumberField
                id="util-units"
                label="Total Units (opt)"
                placeholder="e.g. 2100"
                min={0}
                value={billUnits}
                onChange={(e) => setBillUnits(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <InputField
                id="util-due"
                type="date"
                label="Due Date (optional)"
                value={billDueDate}
                onValueChange={setBillDueDate}
              />
              <SelectField
                id="util-status"
                label="Status"
                value={billStatus}
                onValueChange={setBillStatus}
                items={[
                  { value: "UNPAID", label: "Unpaid" },
                  { value: "PAID", label: "Paid" },
                ]}
              />
            </div>

            <InputField
              id="util-ref"
              label="Bill / Payment Ref (optional)"
              placeholder="e.g. Consumer no. or UPI UTR"
              value={billRef}
              onValueChange={setBillRef}
            />

            <FileInputField
              id="util-photo"
              label="DISCOM Bill Photo / PDF (Optional)"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onFileChange={setBillPhoto}
            />

            <TextareaField
              id="util-notes"
              label="Notes (optional)"
              placeholder="e.g. Covers ground + 1st floor main meter"
              rows={2}
              value={billNotes}
              onValueChange={setBillNotes}
            />

            <SheetFooterBar>
              <Button variant="secondary" disabled={savingBill} onClick={() => setBillSheetOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={savingBill} className="flex-1">
                Save Building Bill
              </Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>

        {/* Approve AC Reading Confirm */}
        <ConfirmDialog
          open={Boolean(approveReadingTarget)}
          onClose={() => !approvingReading && setApproveReadingTarget(null)}
          title="Approve & Notify Tenants?"
          description={
            approveReadingTarget
              ? `Room ${approveReadingTarget.roomNumber} (${approveReadingTarget.periodLabel || approveReadingTarget.billingMonth}) — ${formatINR(approveReadingTarget.totalBillPaise)} will be split equally among ${approveReadingTarget.allocations?.length || 0} tenant(s) and sent as a notification.`
              : ""
          }
          confirmLabel="Approve & Send"
          loading={approvingReading}
          onConfirm={handleApproveReading}
        />

        {/* Delete Utility Bill Confirm */}
        <ConfirmDialog
          open={Boolean(deleteBillTarget)}
          onClose={() => setDeleteBillTarget(null)}
          title="Delete Building Bill?"
          description={
            deleteBillTarget
              ? `Remove the ${deleteBillTarget.periodLabel} bill for ${deleteBillTarget.buildingName}?`
              : ""
          }
          confirmLabel="Delete"
          variant="danger"
          onConfirm={handleDeleteBill}
        />

        {/* Reject AC Payment Sheet */}
        <BottomSheet
          open={Boolean(rejectTarget)}
          onClose={() => setRejectTarget(null)}
          title="Reject AC Bill Payment"
          subtitle="Roommate shares will unlock back to Unpaid."
        >
          <div className="space-y-3">
            <TextareaField
              id="ac-reject-reason"
              label="Rejection Reason (min 3 chars)"
              rows={3}
              required
              value={rejectReason}
              onValueChange={setRejectReason}
              placeholder="e.g., UTR not matched in bank statement"
            />
            <SheetFooterBar>
              <Button variant="secondary" onClick={() => setRejectTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={verifyingId === rejectTarget?._id}
                disabled={rejectReason.trim().length < 3}
                onClick={() => handleVerifyAcPayment(rejectTarget._id, "REJECT", rejectReason.trim())}
                className="flex-1"
              >
                Confirm Reject
              </Button>
            </SheetFooterBar>
          </div>
        </BottomSheet>

        {/* Reverse Approved AC Payment Sheet */}
        <BottomSheet
          open={Boolean(reverseAcTarget)}
          onClose={() => setReverseAcTarget(null)}
          title="Reverse Approved AC Payment"
          subtitle="Creates an offsetting ledger reversal and unlocks roommate shares back to Unpaid."
        >
          <div className="space-y-3">
            <TextareaField
              id="ac-reverse-reason"
              label="Reversal Reason (min 3 chars)"
              rows={3}
              required
              value={rejectReason}
              onValueChange={setRejectReason}
              placeholder="e.g., Duplicate approval / wrong amount"
            />
            <SheetFooterBar>
              <Button variant="secondary" onClick={() => setReverseAcTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={verifyingId === reverseAcTarget?._id}
                disabled={rejectReason.trim().length < 3}
                onClick={() => handleReverseAcPayment(reverseAcTarget._id, rejectReason.trim())}
                className="flex-1"
              >
                Confirm Reversal
              </Button>
            </SheetFooterBar>
          </div>
        </BottomSheet>

        {/* Media Preview */}
        <MediaPreviewSheet
          open={Boolean(previewMedia)}
          onClose={() => setPreviewMedia(null)}
          src={previewMedia?.url || ""}
          title={previewMedia?.title || "Photo Preview"}
        />
      </div>
    </PullToRefresh>
  );
}
