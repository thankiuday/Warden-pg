"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Plus, Zap } from "lucide-react";
import { Badge } from "@/components/keyframery/badge";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  BottomSheet,
  Button,
  Card,
  CheckboxField,
  ComboboxField,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  InputField,
  NumberField,
  SelectField,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import { meterReadingSchema, validateSchema } from "@/lib/clientValidation.js";
import { formatFloorLabel, formatINR, getCurrentMonthIst } from "@/lib/clientFormat.js";
import { calculateRoomElectricity, SPIKE_HIGH_UNITS_THRESHOLD } from "@/lib/electricityCalc.js";

export function ElectricityManager({ role = "OWNER" }) {
  const { showToast } = useToast();
  const [billingMonth, setBillingMonth] = useState(getCurrentMonthIst());
  const [readings, setReadings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [buildings, setBuildings] = useState([]);
  const [buildingFilter, setBuildingFilter] = useState("ALL");
  const [floorFilter, setFloorFilter] = useState("ALL");
  const [defaultRatePaise, setDefaultRatePaise] = useState(null);
  const [defaultFreeUnits, setDefaultFreeUnits] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedRoomKey, setSelectedRoomKey] = useState("");
  const [roomNumber, setRoomNumber] = useState("");
  const [previousReading, setPreviousReading] = useState("");
  const [currentReading, setCurrentReading] = useState("");
  const [isMeterReset, setIsMeterReset] = useState(false);
  const [resetBaseReading, setResetBaseReading] = useState("0");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [meterErrors, setMeterErrors] = useState({});
  const [approveTarget, setApproveTarget] = useState(null);
  const [approving, setApproving] = useState(false);
  const [pendingWarnSubmit, setPendingWarnSubmit] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const qs = buildingFilter !== "ALL" ? `&buildingId=${buildingFilter}` : "";
      const res = await apiFetch(`/api/electricity?billingMonth=${billingMonth}${qs}`);
      setReadings(res.readings || []);
      setRooms(res.rooms || []);
      setBuildings(res.buildings || []);
      setDefaultRatePaise(
        res.ratePerUnitPaise === null || res.ratePerUnitPaise === undefined
          ? null
          : Number(res.ratePerUnitPaise)
      );
      setDefaultFreeUnits(Number(res.freeUnitsPerRoom ?? 0));
      if (res.rooms?.[0]) {
        const first = res.rooms[0];
        setSelectedRoomKey((prev) => {
          if (prev && res.rooms.some((r) => r._id === prev)) return prev;
          setRoomNumber(first.roomNumber || first._id);
          setPreviousReading(String(first.lastMeterReading || 0));
          return first._id;
        });
      }
    } catch (err) {
      setLoadError(err.message || "Could not load meter readings.");
    } finally {
      setLoading(false);
    }
  }, [billingMonth, buildingFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const floorOptions = useMemo(() => {
    const distinct = Array.from(new Set(rooms.map((rm) => rm.floor).filter((f) => f !== undefined && f !== null)));
    distinct.sort((a, b) => Number(a) - Number(b));
    return distinct;
  }, [rooms]);

  const roomByKey = useMemo(() => {
    const map = new Map();
    for (const rm of rooms) {
      map.set(String(rm.roomId || rm.roomNumber), rm);
    }
    return map;
  }, [rooms]);

  const recordedRoomIdSet = useMemo(
    () => new Set(readings.map((r) => String(r.roomId || r.roomNumber))),
    [readings]
  );

  const visibleRooms = useMemo(() => {
    if (floorFilter === "ALL") return rooms;
    return rooms.filter((rm) => String(rm.floor) === String(floorFilter));
  }, [rooms, floorFilter]);

  const visibleReadings = useMemo(() => {
    if (floorFilter === "ALL") return readings;
    return readings.filter((r) => {
      const rm = roomByKey.get(String(r.roomId || r.roomNumber));
      return rm && String(rm.floor) === String(floorFilter);
    });
  }, [readings, floorFilter, roomByKey]);

  const recordedCount = useMemo(
    () => visibleRooms.filter((rm) => recordedRoomIdSet.has(String(rm.roomId || rm.roomNumber))).length,
    [visibleRooms, recordedRoomIdSet]
  );

  const matchedRoom = useMemo(
    () => rooms.find((rm) => rm._id === selectedRoomKey) || null,
    [rooms, selectedRoomKey]
  );

  const activeRatePaise = matchedRoom
    ? matchedRoom.ratePerUnitPaise ?? defaultRatePaise
    : defaultRatePaise;
  const activeFreeUnits = matchedRoom
    ? Number(matchedRoom.freeUnitsPerRoom ?? defaultFreeUnits)
    : defaultFreeUnits;

  const estimatePreview = useMemo(() => {
    if (currentReading === "" || previousReading === "") return null;
    try {
      return calculateRoomElectricity({
        previousReading: Number(previousReading),
        currentReading: Number(currentReading),
        isMeterReset,
        resetBaseReading: Number(resetBaseReading || 0),
        freeUnits: activeFreeUnits,
        ratePerUnitPaise: activeRatePaise,
      });
    } catch {
      return null;
    }
  }, [previousReading, currentReading, isMeterReset, resetBaseReading, activeFreeUnits, activeRatePaise]);

  const submitReading = async (advanceToNext = false) => {
    setSaving(true);
    try {
      await apiFetch("/api/electricity", {
        method: "POST",
        body: {
          roomId: matchedRoom?.roomId || undefined,
          buildingId: matchedRoom?.buildingId || undefined,
          roomNumber: matchedRoom?.roomNumber || roomNumber,
          billingMonth,
          previousReading: role === "OWNER" && previousReading !== "" ? Number(previousReading) : undefined,
          currentReading: Number(currentReading),
          isMeterReset,
          resetBaseReading: Number(resetBaseReading || 0),
          notes,
        },
      });
      showToast(
        estimatePreview?.isSuspicious
          ? "Meter reading saved and flagged for Owner review"
          : "Meter reading saved"
      );
      const recordedKey = selectedRoomKey;
      const updatedRecorded = new Set(recordedRoomIdSet);
      updatedRecorded.add(String(matchedRoom?.roomId || matchedRoom?.roomNumber || roomNumber));
      const pool = visibleRooms.length > 0 ? visibleRooms : rooms;
      const nextUnrecorded = pool.find(
        (rm) => rm._id !== recordedKey && !updatedRecorded.has(String(rm.roomId || rm.roomNumber))
      );
      setCurrentReading("");
      setNotes("");
      setIsMeterReset(false);
      setResetBaseReading("0");
      setPendingWarnSubmit(null);
      if (advanceToNext && nextUnrecorded) {
        setSelectedRoomKey(nextUnrecorded._id);
        setRoomNumber(nextUnrecorded.roomNumber || nextUnrecorded._id);
        setPreviousReading(String(nextUnrecorded.lastMeterReading || 0));
      } else {
        setSheetOpen(false);
      }
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRecord = async (e) => {
    e.preventDefault();
    const advanceToNext = e?.nativeEvent?.submitter?.dataset?.next === "true";
    const check = validateSchema(meterReadingSchema, {
      roomNumber,
      billingMonth,
      previousReading: role === "OWNER" && previousReading !== "" ? Number(previousReading) : undefined,
      currentReading: currentReading === "" ? -1 : Number(currentReading),
      isMeterReset,
      resetBaseReading: Number(resetBaseReading || 0),
      notes,
    });
    if (!check.valid) {
      setMeterErrors(check.errors);
      showToast(Object.values(check.errors)[0], "error");
      return;
    }
    setMeterErrors({});

    if (estimatePreview?.isSuspicious) {
      setPendingWarnSubmit({
        advanceToNext,
        reason: estimatePreview.suspiciousReason,
      });
      return;
    }

    await submitReading(advanceToNext);
  };

  const handleApproveBill = async (id) => {
    setApproving(true);
    try {
      await apiFetch(`/api/electricity/${id}/approve`, { method: "POST" });
      showToast("Electricity shares billed to active tenants");
      setApproveTarget(null);
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Electricity & Meter Readings"
        description="Monthly room readings, suspicious spike detection, and roommate billing split"
        badge={
          !loading && visibleRooms.length > 0 ? (
            <Badge variant={recordedCount === visibleRooms.length ? "success" : "secondary"} className="tabular-nums">
              {recordedCount} / {visibleRooms.length} rooms recorded
            </Badge>
          ) : null
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {buildings.length > 1 && (
              <div className="w-44">
                <SelectField
                  id="el-building-filter"
                  name="buildingFilter"
                  aria-label="Filter meter readings by building"
                  value={buildingFilter}
                  onValueChange={(v) => {
                    setBuildingFilter(v || "ALL");
                    setFloorFilter("ALL");
                    setSelectedRoomKey("");
                  }}
                  items={[
                    { value: "ALL", label: "All Buildings" },
                    ...buildings.map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` })),
                  ]}
                />
              </div>
            )}
            {floorOptions.length > 1 && (
              <div className="w-36">
                <SelectField
                  id="el-floor-filter"
                  name="floorFilter"
                  aria-label="Filter meter readings by floor"
                  value={floorFilter}
                  onValueChange={(v) => setFloorFilter(v || "ALL")}
                  items={[
                    { value: "ALL", label: "All Floors" },
                    ...floorOptions.map((f) => ({
                      value: String(f),
                      label: formatFloorLabel(f),
                    })),
                  ]}
                />
              </div>
            )}
            <input
              type="month"
              aria-label="Select billing month"
              value={billingMonth}
              onChange={(e) => setBillingMonth(e.target.value)}
              className="min-h-[44px] rounded-xl border border-input bg-surface px-3 text-sm font-semibold text-foreground"
            />
            <Button onClick={() => setSheetOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Record Meter
            </Button>
          </div>
        }
      />

      {loading ? (
        <SkeletonCard lines={4} />
      ) : loadError ? (
        <ErrorState title="Could not load meter readings" message={loadError} onRetry={loadData} />
      ) : visibleReadings.length === 0 ? (
        <EmptyState
          icon={Zap}
          title={
            floorFilter === "ALL"
              ? `No readings recorded for ${billingMonth}`
              : `No readings on ${formatFloorLabel(Number(floorFilter))} for ${billingMonth}`
          }
          description="Record current room meter readings to compute roommate electricity shares."
        />
      ) : (
        <div className="space-y-3">
          {visibleReadings.map((r) => (
            <Card
              key={r._id}
              className={r.isSuspicious ? "border-warning/40 bg-warning-soft/50" : ""}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="tabular-nums font-display text-base font-bold text-foreground">
                      {r.buildingName ? `${r.buildingName} · ` : ""}Room {r.roomNumber}
                    </h3>
                    <StatusPill status={r.status} />
                  </div>
                  <p className="tabular-nums mt-1 text-xs text-muted-foreground">
                    Prev: {r.previousReading} → Curr: {r.currentReading} · Consumed:{" "}
                    <strong>{r.unitsConsumed} units</strong> (Billable: {r.billableUnits})
                  </p>
                </div>
                <p className="tabular-nums font-display text-lg font-bold text-foreground">
                  {formatINR(r.totalBillPaise)}
                </p>
              </div>

              {r.isSuspicious && (
                <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-soft p-2.5 text-xs text-warning">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <span>{r.suspiciousReason}</span>
                </div>
              )}

              {r.allocations?.length > 0 && (
                <div className="mt-3 rounded-xl bg-background p-2.5 text-xs">
                  <p className="mb-1 font-semibold text-foreground">Roommate Allocation:</p>
                  <div className="space-y-1">
                    {r.allocations.map((a, idx) => (
                      <div key={String(a.tenantId || a.bedNumber || idx)} className="flex justify-between">
                        <span>
                          {a.tenantName} (Bed {a.bedNumber})
                        </span>
                        <span className="tabular-nums font-semibold">
                          {formatINR(a.amountPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {role === "OWNER" && ["RECORDED", "FLAGGED"].includes(r.status) && (
                <div className="mt-3 border-t border-border pt-2.5">
                  <Button
                    variant="success"
                    className="w-full sm:w-auto"
                    onClick={() => setApproveTarget(r)}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Approve &amp; Attach to Tenant Bills
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Record Room Meter Reading"
      >
        <form onSubmit={handleRecord} className="space-y-3.5">
          <ComboboxField
            id="el-room"
            name="roomNumber"
            label="Room"
            value={selectedRoomKey}
            onValueChange={(val) => {
              setSelectedRoomKey(val);
              const found = rooms.find((rm) => rm._id === val);
              if (found) {
                setRoomNumber(found.roomNumber || found._id);
                setPreviousReading(String(found.lastMeterReading || 0));
              }
            }}
            items={visibleRooms.map((rm) => ({
              value: rm._id,
              keywords: [rm.roomNumber, rm.buildingCode, formatFloorLabel(rm.floor)],
              label: `${rm.buildingCode ? `[${rm.buildingCode}] ` : ""}Room ${rm.roomNumber || rm._id} (Last: ${rm.lastMeterReading})${recordedRoomIdSet.has(String(rm.roomId || rm.roomNumber)) ? " · Recorded" : ""}`,
            }))}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <NumberField
              id="el-prev"
              name="previousReading"
              label="Previous Reading"
              helper={
                role === "WARDEN"
                  ? "Locked to last verified meter reading"
                  : Number(previousReading) === 0
                    ? "First reading for this room"
                    : undefined
              }
              min={0}
              step={1}
              disabled={role === "WARDEN"}
              value={previousReading}
              error={meterErrors.previousReading}
              onChange={(e) => {
                setMeterErrors((prev) => ({ ...prev, previousReading: undefined }));
                setPreviousReading(e.target.value);
              }}
              required
            />
            <NumberField
              id="el-curr"
              name="currentReading"
              label="Current Reading"
              min={0}
              step={1}
              value={currentReading}
              error={meterErrors.currentReading}
              onChange={(e) => {
                setMeterErrors((prev) => ({ ...prev, currentReading: undefined }));
                setCurrentReading(e.target.value);
              }}
              required
            />
          </div>
          <CheckboxField
            label="Meter replaced / rolled over"
            checked={isMeterReset}
            onCheckedChange={(v) => setIsMeterReset(Boolean(v))}
          />
          {isMeterReset && (
            <NumberField
              id="el-reset"
              name="resetBaseReading"
              label="Old Meter Final Reading"
              min={0}
              value={resetBaseReading}
              onChange={(e) => setResetBaseReading(e.target.value)}
            />
          )}
          {estimatePreview && (
            <div
              className={`space-y-1.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                estimatePreview.isSuspicious
                  ? "border-warning/40 bg-warning-soft text-warning"
                  : "border-primary/20 bg-primary-soft/60 text-foreground"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {estimatePreview.isFirstReading ? "First reading · Units consumed" : "Units consumed"}
                </span>
                <span className="tabular-nums text-sm font-bold">
                  {estimatePreview.unitsConsumed} kWh
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  Estimate ({estimatePreview.billableUnits} billable
                  {estimatePreview.freeUnitsApplied > 0 ? `, ${estimatePreview.freeUnitsApplied} free` : ""}
                  {estimatePreview.ratePerUnitPaise !== null
                    ? ` × ${formatINR(estimatePreview.ratePerUnitPaise, { showZeroDecimals: true })}/unit`
                    : ""}
                  )
                </span>
                <span className="tabular-nums text-sm font-bold text-primary">
                  {estimatePreview.rateMissing
                    ? "Rate not set"
                    : `${formatINR(estimatePreview.totalBillPaise)}`}
                </span>
              </div>
              {estimatePreview.unitsConsumed === 0 && !estimatePreview.isSuspicious && (
                <p className="text-[11px] text-muted-foreground">Zero units consumed — ₹0 estimate.</p>
              )}
              {estimatePreview.rateMissing && (
                <p className="text-[11px] text-warning">
                  Electricity rate is not configured for this building — bill estimate is unavailable.
                </p>
              )}
              {estimatePreview.isSuspicious && (
                <div className="flex items-start gap-1.5 pt-1 text-[11px] font-medium text-warning">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {estimatePreview.suspiciousReason} (Spike threshold: {SPIKE_HIGH_UNITS_THRESHOLD} units. Saving will flag it for Owner review.)
                  </span>
                </div>
              )}
            </div>
          )}
          <InputField
            id="el-notes"
            name="notes"
            label="Notes (optional)"
            value={notes}
            onValueChange={setNotes}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="submit" loading={saving} className="w-full">
              Save Reading
            </Button>
            <Button
              type="submit"
              variant="secondary"
              data-next="true"
              loading={saving}
              className="w-full"
            >
              Save &amp; Next Room
            </Button>
          </div>
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title={`Approve Electricity Bill for Room ${approveTarget?.roomNumber || ""}?`}
        message={`Attach ${formatINR(approveTarget?.totalBillPaise || 0)} across ${approveTarget?.allocations?.length || 0} occupant subscription(s)?`}
        confirmLabel="Approve & Bill"
        variant="success"
        loading={approving}
        onConfirm={() => handleApproveBill(approveTarget._id)}
      />

      <ConfirmDialog
        open={Boolean(pendingWarnSubmit)}
        onClose={() => setPendingWarnSubmit(null)}
        title="Unusual Meter Reading — Save Anyway?"
        message={`${pendingWarnSubmit?.reason || ""} You can still save it now; it will be marked FLAGGED for Owner review before tenants are billed.`}
        confirmLabel="Save & Flag for Review"
        variant="primary"
        loading={saving}
        onConfirm={() => submitReading(Boolean(pendingWarnSubmit?.advanceToNext))}
      />
    </div>
  );
}
