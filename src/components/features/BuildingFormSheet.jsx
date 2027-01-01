"use client";

import { useEffect, useState } from "react";
import { Building2, Save } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAccordion,
  BottomSheet,
  Button,
  InputField,
  NumberField,
  PasswordField,
  SelectField,
  TextareaField,
} from "@/components/ui/Primitives.jsx";
import { suggestBuildingCode } from "@/lib/clientFormat.js";

export function BuildingFormSheet({ open, building = null, onClose, onSaved }) {
  const { showToast } = useToast();
  const isEdit = Boolean(building?._id);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [landmark, setLandmark] = useState("");
  const [totalFloors, setTotalFloors] = useState("3");
  const [genderPolicy, setGenderPolicy] = useState("CO_LIVING");
  const [wifiSsid, setWifiSsid] = useState("");
  const [wifiPassword, setWifiPassword] = useState("");
  const [electricityRateRupees, setElectricityRateRupees] = useState("");
  const [electricityFreeUnitsPerRoom, setElectricityFreeUnitsPerRoom] = useState("");
  const [electricitySharingPolicy, setElectricitySharingPolicy] = useState("");
  const [houseRulesText, setHouseRulesText] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (building?._id) {
      setName(building.name || "");
      setCode(building.code || "");
      setCodeTouched(true);
      setAddress(building.address || "");
      setCity(building.city || "");
      setLandmark(building.landmark || "");
      setTotalFloors(String(building.totalFloors || 1));
      setGenderPolicy(building.genderPolicy || "CO_LIVING");
      setWifiSsid(building.wifiSsid || "");
      setWifiPassword(building.wifiPassword || "");
      setElectricityRateRupees(
        building.electricityRatePerUnitPaise !== null &&
          building.electricityRatePerUnitPaise !== undefined
          ? String(building.electricityRatePerUnitPaise / 100)
          : ""
      );
      setElectricityFreeUnitsPerRoom(
        building.electricityFreeUnitsPerRoom !== null &&
          building.electricityFreeUnitsPerRoom !== undefined
          ? String(building.electricityFreeUnitsPerRoom)
          : ""
      );
      setElectricitySharingPolicy(building.electricitySharingPolicy || "");
      setHouseRulesText((building.houseRules || []).join("\n"));
      setNotes(building.notes || "");
    } else {
      setName("");
      setCode("");
      setCodeTouched(false);
      setAddress("");
      setCity("");
      setLandmark("");
      setTotalFloors("3");
      setGenderPolicy("CO_LIVING");
      setWifiSsid("");
      setWifiPassword("");
      setElectricityRateRupees("");
      setElectricityFreeUnitsPerRoom("");
      setElectricitySharingPolicy("");
      setHouseRulesText("");
      setNotes("");
    }
  }, [open, building]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      showToast("Building name and short code are required.", "error");
      return;
    }

    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        address: address.trim(),
        city: city.trim(),
        landmark: landmark.trim(),
        totalFloors: Number(totalFloors || 1),
        genderPolicy,
        wifiSsid: wifiSsid.trim(),
        wifiPassword: wifiPassword.trim(),
        electricityRateRupees: electricityRateRupees === "" ? null : Number(electricityRateRupees),
        electricityFreeUnitsPerRoom:
          electricityFreeUnitsPerRoom === "" ? null : Number(electricityFreeUnitsPerRoom),
        electricitySharingPolicy,
        houseRules: houseRulesText
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean),
        notes: notes.trim(),
      };

      const res = isEdit
        ? await apiFetch(`/api/buildings/${building._id}`, {
            method: "PATCH",
            body: payload,
          })
        : await apiFetch("/api/buildings", {
            method: "POST",
            body: payload,
          });

      showToast(
        isEdit
          ? `Building "${res.building.name}" updated`
          : `Building "${res.building.name}" created! Now add floors & rooms.`
      );
      onClose?.();
      onSaved?.(res.building, !isEdit);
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
      title={isEdit ? `Edit ${building.name}` : "Create New PG Building"}
      subtitle={
        isEdit
          ? "Update building details or optional overrides."
          : "Add a building first, then generate floor-wise AC / Non-AC rooms inside it."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <InputField
              id="bld-name"
              name="name"
              label="Building Name"
              placeholder="e.g., Sunrise Residency"
              value={name}
              onValueChange={(v) => {
                setName(v);
                if (!codeTouched) setCode(suggestBuildingCode(v));
              }}
              required
            />
          </div>
          <InputField
            id="bld-code"
            name="code"
            label="Short Code"
            placeholder="SR"
            maxLength={12}
            value={code}
            onValueChange={(v) => {
              setCodeTouched(true);
              setCode(String(v).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12));
            }}
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField
            id="bld-floors"
            name="totalFloors"
            label="Total Floors (incl. Ground)"
            min={1}
            max={30}
            value={totalFloors}
            onChange={(e) => setTotalFloors(e.target.value)}
            required
          />
          <SelectField
            id="bld-gender"
            name="genderPolicy"
            label="Resident Type"
            value={genderPolicy}
            onValueChange={setGenderPolicy}
            items={[
              { value: "CO_LIVING", label: "Co-Living (All)" },
              { value: "BOYS", label: "Boys PG" },
              { value: "GIRLS", label: "Girls PG" },
            ]}
          />
        </div>

        <InputField
          id="bld-address"
          name="address"
          label="Address"
          placeholder="Street, area, locality"
          value={address}
          onValueChange={setAddress}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <InputField
            id="bld-city"
            name="city"
            label="City"
            placeholder="e.g., Bengaluru"
            value={city}
            onValueChange={setCity}
          />
          <InputField
            id="bld-landmark"
            name="landmark"
            label="Landmark (optional)"
            placeholder="Near Metro / Temple"
            value={landmark}
            onValueChange={setLandmark}
          />
        </div>

        <AppAccordion
          items={[
            {
              value: "overrides",
              title: "Optional Building Overrides (Wi-Fi, Electricity & Rules)",
              content: (
                <div className="space-y-3 pt-1">
                  <p className="text-[11px] text-muted-foreground">
                    Leave blank to automatically inherit your main PG Settings.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <InputField
                      id="bld-wifi"
                      name="wifiSsid"
                      label="Wi-Fi Name (SSID)"
                      value={wifiSsid}
                      onValueChange={setWifiSsid}
                    />
                    <PasswordField
                      id="bld-wifipass"
                      name="wifiPassword"
                      label="Wi-Fi Password"
                      value={wifiPassword}
                      onValueChange={setWifiPassword}
                    />
                    <NumberField
                      id="bld-elrate"
                      name="electricityRateRupees"
                      label="Electricity ₹ / Unit (optional)"
                      min={0}
                      step={0.5}
                      placeholder="Inherit global"
                      value={electricityRateRupees}
                      onChange={(e) => setElectricityRateRupees(e.target.value)}
                    />
                    <NumberField
                      id="bld-elfree"
                      name="electricityFreeUnitsPerRoom"
                      label="Free Units / Room (optional)"
                      min={0}
                      placeholder="Inherit global"
                      value={electricityFreeUnitsPerRoom}
                      onChange={(e) => setElectricityFreeUnitsPerRoom(e.target.value)}
                    />
                  </div>
                  <SelectField
                    id="bld-elshare"
                    name="electricitySharingPolicy"
                    label="Electricity Split Policy"
                    value={electricitySharingPolicy}
                    onValueChange={setElectricitySharingPolicy}
                    items={[
                      { value: "", label: "Inherit Main PG Settings" },
                      { value: "EQUAL_ROOMMATES", label: "Equal Split Among Roommates" },
                      { value: "PRORATA_DAYS", label: "Pro-Rata by Occupied Days" },
                    ]}
                  />
                  <TextareaField
                    id="bld-rules"
                    name="houseRules"
                    label="Custom House Rules (one per line)"
                    rows={3}
                    placeholder="Leave blank to use main PG house rules"
                    value={houseRulesText}
                    onValueChange={setHouseRulesText}
                  />
                  <TextareaField
                    id="bld-notes"
                    name="notes"
                    label="Internal Notes (optional)"
                    rows={2}
                    value={notes}
                    onValueChange={setNotes}
                  />
                </div>
              ),
            },
          ]}
        />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={onClose}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button type="submit" loading={busy} className="w-full sm:w-auto">
            {isEdit ? <Save className="h-4 w-4" aria-hidden="true" /> : <Building2 className="h-4 w-4" aria-hidden="true" />}
            {isEdit ? "Save Changes" : "Create Building"}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
