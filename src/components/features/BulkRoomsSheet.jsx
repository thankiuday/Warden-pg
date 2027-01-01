"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/keyframery/badge";
import { Layers, Snowflake, Sparkles } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppSegmentedControl,
  BottomSheet,
  Button,
  InputField,
  NumberField,
  SelectField,
  SwitchField,
} from "@/components/ui/Primitives.jsx";
import { SheetFooterBar } from "@/components/ui/mobile";
import { formatFloorLabel, formatINR } from "@/lib/clientFormat.js";

const BEDS_BY_SHARING = {
  SINGLE: 1,
  DOUBLE: 2,
  TRIPLE: 3,
  QUAD: 4,
  DORM: 6,
};

export function BulkRoomsSheet({
  open,
  building,
  defaultFloor = 0,
  onClose,
  onCreated,
}) {
  const { showToast } = useToast();
  const [floor, setFloor] = useState(String(defaultFloor));
  const [prefix, setPrefix] = useState("");
  const [startNumber, setStartNumber] = useState("101");
  const [count, setCount] = useState("4");
  const [sharingType, setSharingType] = useState("DOUBLE");
  const [roomType, setRoomType] = useState("NON_AC");
  const [baseRentRupees, setBaseRentRupees] = useState("0");
  const [dormBedCount, setDormBedCount] = useState("6");
  const [attachedBathroom, setAttachedBathroom] = useState(true);
  const [hasBalcony, setHasBalcony] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const f = Number(defaultFloor || 0);
    setFloor(String(f));
    if (f === 0) {
      setPrefix("G-");
      setStartNumber("1");
    } else {
      setPrefix("");
      setStartNumber(String(f * 100 + 1));
    }
    setCount("4");
  }, [open, defaultFloor]);

  const handleFloorChange = (val) => {
    setFloor(val);
    const f = Number(val || 0);
    if (f === 0) {
      setPrefix("G-");
      setStartNumber("1");
    } else {
      setPrefix("");
      setStartNumber(String(f * 100 + 1));
    }
  };

  const floorOptions = useMemo(() => {
    const maxF = Math.max(Number(building?.totalFloors || 1) + 1, Number(floor || 0) + 1, 4);
    const opts = [];
    for (let f = 0; f < maxF; f += 1) {
      opts.push({ value: String(f), label: formatFloorLabel(f) });
    }
    return opts;
  }, [building?.totalFloors, floor]);

  const previewNumbers = useMemo(() => {
    const start = Math.max(1, Number(startNumber || 1));
    const n = Math.min(50, Math.max(1, Number(count || 1)));
    const padLength = Number(floor) === 0 ? 2 : 0;
    const arr = [];
    for (let i = 0; i < n; i += 1) {
      const raw = String(start + i);
      const padded = padLength > 0 ? raw.padStart(padLength, "0") : raw;
      arr.push(`${prefix}${padded}`);
    }
    return arr;
  }, [prefix, startNumber, count, floor]);

  const bedsPerRoom =
    sharingType === "DORM"
      ? Math.min(16, Math.max(2, Number(dormBedCount || 6)))
      : BEDS_BY_SHARING[sharingType] || 2;
  const totalBedsToCreate = previewNumbers.length * bedsPerRoom;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!building?._id) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/buildings/${building._id}/rooms/bulk`, {
        method: "POST",
        body: {
          floor: Number(floor),
          prefix,
          startNumber: Number(startNumber || 1),
          count: Number(count || 1),
          padLength: Number(floor) === 0 ? 2 : 0,
          sharingType,
          roomType,
          baseRentRupees: Number(baseRentRupees || 0),
          dormBedCount: Number(dormBedCount || 6),
          attachedBathroom,
          hasBalcony,
        },
      });
      const skipText = res.skippedRoomNumbers?.length
        ? ` (${res.skippedRoomNumbers.length} already existed and were skipped)`
        : "";
      showToast(
        `Created ${res.createdRoomsCount} rooms and ${res.createdBedsCount} beds${skipText}`
      );
      onClose?.();
      onCreated?.(res);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        if (!busy) onClose?.();
      }}
      title="Bulk Generate Floor Rooms"
      subtitle={
        building
          ? `Quickly add multiple rooms and auto-create beds inside ${building.name}`
          : ""
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            id="bulk-floor"
            name="floor"
            label="Select Floor"
            value={floor}
            onValueChange={handleFloorChange}
            items={floorOptions}
          />
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-foreground">Room Cooling</span>
            <AppSegmentedControl
              ariaLabel="Room Cooling Type"
              value={roomType}
              onValueChange={(v) => setRoomType(v || "NON_AC")}
              className="w-full"
              options={[
                { value: "NON_AC", label: "Non-AC" },
                {
                  value: "AC",
                  label: (
                    <span className="inline-flex items-center gap-1">
                      <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
                      AC
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <InputField
            id="bulk-prefix"
            name="prefix"
            label="Prefix"
            placeholder="e.g. G-"
            maxLength={10}
            value={prefix}
            onValueChange={setPrefix}
          />
          <NumberField
            id="bulk-start"
            name="startNumber"
            label="Start #"
            placeholder="e.g. 101"
            min={1}
            max={9999}
            value={startNumber}
            onChange={(e) => setStartNumber(e.target.value)}
            required
          />
          <NumberField
            id="bulk-count"
            name="count"
            label="How Many"
            placeholder="e.g. 6"
            min={1}
            max={50}
            value={count}
            onChange={(e) => setCount(e.target.value)}
            required
          />
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold text-foreground">Sharing Type</span>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { value: "SINGLE", label: "1" },
                { value: "DOUBLE", label: "2" },
                { value: "TRIPLE", label: "3" },
                { value: "QUAD", label: "4" },
                { value: "DORM", label: "Dorm" },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSharingType(opt.value)}
                  className={`tap-press min-h-[42px] rounded-xl border text-xs font-bold transition ${
                    sharingType === opt.value
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border bg-surface text-foreground hover:bg-muted/60"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <NumberField
            id="bulk-rent"
            name="baseRentRupees"
            label="Suggested Rent / Bed (INR, optional)"
            helper="Set exact negotiated rent per tenant when assigning a bed"
            placeholder="e.g., 8500 (or leave 0)"
            min={0}
            step={500}
            value={baseRentRupees}
            onChange={(e) => setBaseRentRupees(e.target.value)}
          />
        </div>

        {sharingType === "DORM" && (
          <NumberField
            id="bulk-dormbeds"
            name="dormBedCount"
            label="Beds Per Dorm Room"
            placeholder="e.g. 4"
            min={2}
            max={16}
            value={dormBedCount}
            onChange={(e) => setDormBedCount(e.target.value)}
          />
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          <SwitchField
            label="Attached Bathroom"
            checked={attachedBathroom}
            onCheckedChange={setAttachedBathroom}
          />
          <SwitchField
            label="Balcony"
            checked={hasBalcony}
            onCheckedChange={setHasBalcony}
          />
        </div>

        {/* Live Generation Preview */}
        <div className="space-y-2 rounded-2xl border border-border bg-background/70 p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Live Preview
            </span>
            <span className="tabular-nums text-[11px] font-semibold text-muted-foreground">
              {previewNumbers.length} rooms · {totalBedsToCreate} beds
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {previewNumbers.slice(0, 12).map((rn) => (
              <Badge key={rn} variant="secondary" className="tabular-nums text-[11px]">
                {rn}
              </Badge>
            ))}
            {previewNumbers.length > 12 && (
              <Badge variant="secondary" className="text-[11px]">
                +{previewNumbers.length - 12} more
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {formatFloorLabel(floor)} · {roomType === "AC" ? "AC" : "Non-AC"} · {sharingType} ·{" "}
            {formatINR(Number(baseRentRupees || 0) * 100)}/bed (existing rooms skipped automatically)
          </p>
        </div>

        <SheetFooterBar>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={onClose}
            className="flex-1 sm:flex-initial"
          >
            Cancel
          </Button>
          <Button type="submit" loading={busy} className="flex-1">
            <Layers className="h-4 w-4" aria-hidden="true" />
            Generate {previewNumbers.length} Rooms ({totalBedsToCreate})
          </Button>
        </SheetFooterBar>
      </form>
    </BottomSheet>
  );
}
