"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { TimeInput } from "@ui-sdk/react/time-input";
import { Mail, Plus, Save, Trash2, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { SoftDeleteAccountSheet } from "@/components/features/SoftDeleteAccountSheet.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAccordion,
  AppAvatar,
  AppTabs,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  InputField,
  NumberField,
  PasswordField,
  SelectField,
  SkeletonCard,
  StatusPill,
  SwitchField,
  TextareaField,
} from "@/components/ui/Primitives.jsx";

export default function OwnerSettingsPage() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState("policy");
  const [settings, setSettings] = useState(null);
  const [staff, setStaff] = useState([]);
  const [wardens, setWardens] = useState([]);
  const [buildings, setBuildings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);

  // Settings fields
  const [pgName, setPgName] = useState("");
  const [address, setAddress] = useState("");
  const [wifiSsid, setWifiSsid] = useState("");
  const [wifiPassword, setWifiPassword] = useState("");
  const [houseRulesText, setHouseRulesText] = useState("");
  const [defaultBillingCycleType, setDefaultBillingCycleType] = useState("ROLLING_ANNIVERSARY");
  const [fixedBillingDay, setFixedBillingDay] = useState("1");
  const [paymentGraceDays, setPaymentGraceDays] = useState("5");
  const [overdueRepeatDays, setOverdueRepeatDays] = useState("3");
  const [testEmailTo, setTestEmailTo] = useState("");
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [securityDepositEnabled, setSecurityDepositEnabled] = useState(true);
  const [defaultSecurityDepositMonths, setDefaultSecurityDepositMonths] = useState("1");
  const [electricityRateRupees, setElectricityRateRupees] = useState("9");
  const [electricityFreeUnitsPerRoom, setElectricityFreeUnitsPerRoom] = useState("0");
  const [electricitySharingPolicy, setElectricitySharingPolicy] = useState("EQUAL_ROOMMATES");
  const [noticePeriodDays, setNoticePeriodDays] = useState("30");
  const [allowPartialPayments, setAllowPartialPayments] = useState(true);
  const [requirePaymentScreenshot, setRequirePaymentScreenshot] = useState(true);
  const [reminderDaysBeforeDue, setReminderDaysBeforeDue] = useState("3");
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(true);

  // Staff contact modal
  const [staffOpen, setStaffOpen] = useState(false);
  const [stName, setStName] = useState("");
  const [stRole, setStRole] = useState("WARDEN");
  const [stPhone, setStPhone] = useState("");
  const [stStartTime, setStStartTime] = useState("09:00");
  const [stEndTime, setStEndTime] = useState("21:00");
  const [staffSaving, setStaffSaving] = useState(false);

  // Warden login account modal
  const [wardenOpen, setWardenOpen] = useState(false);
  const [wardenSaving, setWardenSaving] = useState(false);
  const [deleteWardenTarget, setDeleteWardenTarget] = useState(null);
  const [toggleWardenTarget, setToggleWardenTarget] = useState(null);
  const [togglingWarden, setTogglingWarden] = useState(false);
  const [assignWardenTarget, setAssignWardenTarget] = useState(null);
  const [assignBuildingIds, setAssignBuildingIds] = useState([]);
  const [assignSaving, setAssignSaving] = useState(false);
  const [wName, setWName] = useState("");
  const [wPhone, setWPhone] = useState("");
  const [wEmail, setWEmail] = useState("");
  const [wPin, setWPin] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [cfgRes, stRes, wRes, bRes] = await Promise.all([
        apiFetch("/api/settings"),
        apiFetch("/api/staff"),
        apiFetch("/api/users/warden"),
        apiFetch("/api/buildings").catch(() => ({ buildings: [] })),
      ]);
      const s = cfgRes.settings;
      setSettings(s);
      setPgName(s.pgName || "");
      setAddress(s.address || "");
      setWifiSsid(s.wifiSsid || "");
      setWifiPassword(s.wifiPassword || "");
      setHouseRulesText((s.houseRules || []).join("\n"));
      setDefaultBillingCycleType(s.defaultBillingCycleType || "ROLLING_ANNIVERSARY");
      setFixedBillingDay(String(s.fixedBillingDay || 1));
      setPaymentGraceDays(String(s.paymentGraceDays ?? 5));
      setOverdueRepeatDays(String(s.overdueRepeatDays ?? 3));
      setTestEmailTo((prev) => prev || s.contactEmail || "");
      setSecurityDepositEnabled(s.securityDepositEnabled !== false);
      setDefaultSecurityDepositMonths(String(s.defaultSecurityDepositMonths ?? 1));
      setElectricityRateRupees(String((s.electricityRatePerUnitPaise || 900) / 100));
      setElectricityFreeUnitsPerRoom(String(s.electricityFreeUnitsPerRoom || 0));
      setElectricitySharingPolicy(s.electricitySharingPolicy || "EQUAL_ROOMMATES");
      setNoticePeriodDays(String(s.noticePeriodDays || 30));
      setAllowPartialPayments(Boolean(s.allowPartialPayments));
      setRequirePaymentScreenshot(Boolean(s.requirePaymentScreenshot));
      setReminderDaysBeforeDue(String(s.reminderDaysBeforeDue || 3));
      setEmailNotificationsEnabled(Boolean(s.emailNotificationsEnabled));

      setStaff(stRes.contacts || []);
      setWardens(wRes.wardens || []);
      setBuildings(bRes.buildings || []);
    } catch (err) {
      setLoadError(err.message || "Could not load PG settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "policy" || tab === "wardens" || tab === "staff") setActiveTab(tab);
    }
  }, [loadAll]);

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const res = await apiFetch("/api/emails/test", {
        method: "POST",
        body: { to: testEmailTo.trim() },
      });
      showToast(`Test email sent to ${res.to}! Check your inbox.`);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/settings", {
        method: "PATCH",
        body: {
          pgName,
          address,
          wifiSsid,
          wifiPassword,
          houseRules: houseRulesText.split("\n").map((x) => x.trim()).filter(Boolean),
          defaultBillingCycleType,
          fixedBillingDay: Number(fixedBillingDay),
          paymentGraceDays: Number(paymentGraceDays),
          overdueRepeatDays: Number(overdueRepeatDays),
          securityDepositEnabled,
          defaultSecurityDepositMonths: securityDepositEnabled
            ? Number(defaultSecurityDepositMonths)
            : 0,
          electricityRateRupees: Number(electricityRateRupees),
          electricityFreeUnitsPerRoom: Number(electricityFreeUnitsPerRoom),
          electricitySharingPolicy,
          noticePeriodDays: Number(noticePeriodDays),
          allowPartialPayments,
          requirePaymentScreenshot,
          reminderDaysBeforeDue: Number(reminderDaysBeforeDue),
          emailNotificationsEnabled,
        },
      });
      showToast("PG Settings updated");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleAddStaff = async (e) => {
    e.preventDefault();
    setStaffSaving(true);
    try {
      await apiFetch("/api/staff", {
        method: "POST",
        body: {
          name: stName,
          role: stRole,
          callNumber: stPhone,
          whatsappNumber: stPhone,
          dutyHours: `${stStartTime} - ${stEndTime}`,
        },
      });
      showToast("Staff contact added");
      setStaffOpen(false);
      setStName("");
      setStPhone("");
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setStaffSaving(false);
    }
  };

  const handleAddWarden = async (e) => {
    e.preventDefault();
    setWardenSaving(true);
    try {
      await apiFetch("/api/users/warden", {
        method: "POST",
        body: { name: wName, phone: wPhone, email: wEmail, pin: wPin },
      });
      showToast("Warden login account created");
      setWardenOpen(false);
      setWName("");
      setWPhone("");
      setWEmail("");
      setWPin("");
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setWardenSaving(false);
    }
  };

  const toggleWardenStatus = async () => {
    if (!toggleWardenTarget?._id) return;
    setTogglingWarden(true);
    try {
      const next = toggleWardenTarget.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      await apiFetch("/api/users/warden", {
        method: "PATCH",
        body: { wardenId: toggleWardenTarget._id, status: next },
      });
      showToast(`Warden ${next}`);
      setToggleWardenTarget(null);
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setTogglingWarden(false);
    }
  };

  const handleSaveWardenBuildings = async (e) => {
    e.preventDefault();
    if (!assignWardenTarget?._id) return;
    setAssignSaving(true);
    try {
      await apiFetch("/api/users/warden", {
        method: "PATCH",
        body: {
          wardenId: assignWardenTarget._id,
          assignedBuildingIds: assignBuildingIds,
        },
      });
      showToast(
        assignBuildingIds.length === 0
          ? `${assignWardenTarget.name} can now access all buildings.`
          : `Updated building access for ${assignWardenTarget.name}.`
      );
      setAssignWardenTarget(null);
      await loadAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setAssignSaving(false);
    }
  };

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Centralized PG Settings & Staff"
          description="Changes to billing, electricity, and payment policies apply to subsequent billing cycles and calculations."
        />

        {loading ? (
          <SkeletonCard lines={6} />
        ) : loadError || !settings ? (
          <ErrorState
            title="Could not load PG settings"
            message={loadError || "Unable to fetch property settings."}
            onRetry={loadAll}
          />
        ) : (
          <AppTabs
            value={activeTab}
            onValueChange={(v) => v && setActiveTab(v)}
            tabs={[
              {
                value: "policy",
                label: "PG Policy",
                content: (
                  <form onSubmit={handleSaveSettings} className="space-y-4">
                    <AppAccordion
                      multiple
                      defaultValue={["property", "billing"]}
                      items={[
                        {
                          value: "property",
                          title: "Property Information & Wi-Fi",
                          content: (
                            <div className="grid gap-3 pt-1 sm:grid-cols-2">
                              <InputField
                                id="set-name"
                                name="pgName"
                                label="PG Name"
                                placeholder="e.g. Sunrise Residency PG"
                                autoComplete="organization"
                                value={pgName}
                                onValueChange={setPgName}
                                required
                              />
                              <InputField
                                id="set-addr"
                                name="address"
                                label="Property Address"
                                placeholder="Street, area, city, pincode"
                                autoComplete="street-address"
                                value={address}
                                onValueChange={setAddress}
                              />
                              <InputField
                                id="set-ssid"
                                name="wifiSsid"
                                label="Wi-Fi SSID"
                                placeholder="e.g. SunrisePG_5G"
                                autoComplete="off"
                                value={wifiSsid}
                                onValueChange={setWifiSsid}
                              />
                              <PasswordField
                                id="set-wpass"
                                name="wifiPassword"
                                label="Wi-Fi Password"
                                placeholder="Enter Wi-Fi password"
                                autoComplete="new-password"
                                value={wifiPassword}
                                onValueChange={setWifiPassword}
                              />
                            </div>
                          ),
                        },
                        {
                          value: "billing",
                          title: "Billing, Payments & Notice Policy",
                          content: (
                            <div className="space-y-3 pt-1">
                              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <SelectField
                                  id="set-cycle"
                                  name="defaultBillingCycleType"
                                  label="Default Billing Cycle"
                                  value={defaultBillingCycleType}
                                  onValueChange={setDefaultBillingCycleType}
                                  items={[
                                    { value: "ROLLING_ANNIVERSARY", label: "Same Day Next Month (Rolling)" },
                                    { value: "FIXED_FIRST", label: "Fixed Billing Day (Pro-rata)" },
                                  ]}
                                />
                                <NumberField
                                  id="set-bday"
                                  name="fixedBillingDay"
                                  label="Fixed Billing Day (1-28)"
                                  placeholder="e.g. 1"
                                  min={1}
                                  max={28}
                                  value={fixedBillingDay}
                                  onChange={(e) => setFixedBillingDay(e.target.value)}
                                />
                                <NumberField
                                  id="set-grace"
                                  name="paymentGraceDays"
                                  label="Payment Grace Days"
                                  placeholder="e.g. 5"
                                  min={0}
                                  max={15}
                                  value={paymentGraceDays}
                                  onChange={(e) => setPaymentGraceDays(e.target.value)}
                                />
                                <NumberField
                                  id="set-repeat"
                                  name="overdueRepeatDays"
                                  label="Overdue Repeat (Days)"
                                  placeholder="e.g. 3"
                                  min={1}
                                  max={14}
                                  value={overdueRepeatDays}
                                  onChange={(e) => setOverdueRepeatDays(e.target.value)}
                                />
                                <NumberField
                                  id="set-notice"
                                  name="noticePeriodDays"
                                  label="Notice Period (Days)"
                                  placeholder="e.g. 30"
                                  min={0}
                                  value={noticePeriodDays}
                                  onChange={(e) => setNoticePeriodDays(e.target.value)}
                                />
                                <NumberField
                                  id="set-depmonths"
                                  name="defaultSecurityDepositMonths"
                                  label="Default Deposit (Months)"
                                  placeholder="e.g. 1"
                                  min={0}
                                  max={12}
                                  disabled={!securityDepositEnabled}
                                  value={securityDepositEnabled ? defaultSecurityDepositMonths : "0"}
                                  onChange={(e) => setDefaultSecurityDepositMonths(e.target.value)}
                                />
                              </div>
                              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                                <SwitchField
                                  label="Default: Collect Deposit on Onboarding"
                                  description="Pre-checks the deposit switch for new tenants — you can still turn it on or off per tenant"
                                  checked={securityDepositEnabled}
                                  onCheckedChange={setSecurityDepositEnabled}
                                />
                                <SwitchField
                                  label="Allow Partial Payments"
                                  checked={allowPartialPayments}
                                  onCheckedChange={setAllowPartialPayments}
                                />
                                <SwitchField
                                  label="Require Screenshot"
                                  checked={requirePaymentScreenshot}
                                  onCheckedChange={setRequirePaymentScreenshot}
                                />
                                <SwitchField
                                  label="Email Reminders"
                                  checked={emailNotificationsEnabled}
                                  onCheckedChange={setEmailNotificationsEnabled}
                                />
                              </div>
                              <div className="flex flex-col gap-2 rounded-xl border border-border bg-background/60 p-3 sm:flex-row sm:items-end">
                                <div className="flex-1">
                                  <InputField
                                    id="set-testemail"
                                    name="testEmailTo"
                                    type="email"
                                    label="Test SMTP Email Delivery"
                                    placeholder="your-email@gmail.com"
                                    value={testEmailTo}
                                    onValueChange={setTestEmailTo}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        if (testEmailTo.trim() && !sendingTestEmail) {
                                          handleSendTestEmail();
                                        }
                                      }
                                    }}
                                  />
                                </div>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  loading={sendingTestEmail}
                                  onClick={handleSendTestEmail}
                                >
                                  <Mail className="h-4 w-4" aria-hidden="true" />
                                  Send Test Email
                                </Button>
                              </div>
                            </div>
                          ),
                        },
                        {
                          value: "electricity",
                          title: "Electricity Rates & Reminder Schedule",
                          content: (
                            <div className="grid gap-3 pt-1 sm:grid-cols-2">
                              <NumberField
                                id="set-elrate"
                                name="electricityRateRupees"
                                label="Electricity Rate (INR / Unit)"
                                placeholder="e.g. 9"
                                min={0}
                                step={0.5}
                                value={electricityRateRupees}
                                onChange={(e) => setElectricityRateRupees(e.target.value)}
                              />
                              <NumberField
                                id="set-elfree"
                                name="electricityFreeUnitsPerRoom"
                                label="Free Units Per Room"
                                placeholder="e.g. 0"
                                min={0}
                                value={electricityFreeUnitsPerRoom}
                                onChange={(e) => setElectricityFreeUnitsPerRoom(e.target.value)}
                              />
                              <SelectField
                                id="set-elshare"
                                name="electricitySharingPolicy"
                                label="Electricity Split Policy"
                                value={electricitySharingPolicy}
                                onValueChange={setElectricitySharingPolicy}
                                items={[
                                  { value: "EQUAL_ROOMMATES", label: "Equal Split Among Roommates" },
                                  { value: "PRORATA_DAYS", label: "Pro-Rata by Occupied Days" },
                                ]}
                              />
                              <NumberField
                                id="set-remdays"
                                name="reminderDaysBeforeDue"
                                label="Reminder Days Before Due"
                                placeholder="e.g. 3"
                                min={1}
                                max={15}
                                value={reminderDaysBeforeDue}
                                onChange={(e) => setReminderDaysBeforeDue(e.target.value)}
                              />
                            </div>
                          ),
                        },
                        {
                          value: "rules",
                          title: "House Rules (Tenant Visible)",
                          content: (
                            <TextareaField
                              id="set-rules"
                              name="houseRules"
                              label="House Rules (one per line)"
                              placeholder="e.g. Gate closes at 10:30 PM&#10;No loud music after 10 PM"
                              rows={4}
                              value={houseRulesText}
                              onValueChange={setHouseRulesText}
                            />
                          ),
                        },
                      ]}
                    />

                    <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 -mx-3 border-t border-border/80 bg-surface/95 px-3 py-3 backdrop-blur-md sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
                      <Button type="submit" loading={saving} className="w-full sm:w-auto">
                        <Save className="h-4 w-4" aria-hidden="true" />
                        Save Settings
                      </Button>
                    </div>
                  </form>
                ),
              },
              {
                value: "wardens",
                label: `Warden Logins (${wardens.length})`,
                content: (
                  <Card>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-sm font-bold text-foreground">
                        Warden Login Accounts
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href="/owner/deleted-accounts"
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          View Deleted
                        </Link>
                        <Button variant="secondary" onClick={() => setWardenOpen(true)}>
                          <UserPlus className="h-4 w-4" aria-hidden="true" />
                          Add Warden Login
                        </Button>
                      </div>
                    </div>
                    <div className="divide-y divide-border">
                      {wardens.length === 0 ? (
                        <p className="py-3 text-xs text-muted-foreground">
                          No warden login accounts yet.
                        </p>
                      ) : (
                        wardens.map((w) => (
                          <div
                            key={w._id}
                            className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <AppAvatar name={w.name} sizeClass="h-9 w-9" />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-foreground">{w.name}</p>
                                <p className="tabular-nums text-muted-foreground">
                                  {w.phone} ·{" "}
                                  {!w.assignedBuildingIds?.length
                                    ? "All Buildings"
                                    : `${w.assignedBuildingIds.length} building(s) assigned`}
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {buildings.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAssignWardenTarget(w);
                                    setAssignBuildingIds(w.assignedBuildingIds || []);
                                  }}
                                  className="inline-flex min-h-[34px] items-center rounded-lg border border-border bg-surface px-2.5 text-[11px] font-semibold text-foreground transition hover:bg-muted"
                                >
                                  Buildings
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setToggleWardenTarget(w)}
                                title="Click to toggle Active / Inactive"
                                aria-label={`Toggle status for ${w.name} (currently ${w.status})`}
                              >
                                <StatusPill status={w.status} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteWardenTarget(w)}
                                aria-label={`Delete Warden account ${w.name}`}
                                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg px-2 text-xs font-semibold text-danger transition hover:bg-danger-soft"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                <span className="ml-1 hidden sm:inline">Delete</span>
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </Card>
                ),
              },
              {
                value: "staff",
                label: `Staff Directory (${staff.length})`,
                content: (
                  <Card>
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="font-display text-sm font-bold text-foreground">
                        Staff Directory (Tenant Visible)
                      </h2>
                      <Button variant="secondary" onClick={() => setStaffOpen(true)}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Add Contact
                      </Button>
                    </div>
                    <div className="divide-y divide-border">
                      {staff.map((c) => (
                        <div
                          key={c._id}
                          className="flex items-center justify-between py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <AppAvatar name={c.name} sizeClass="h-9 w-9" />
                            <div>
                              <p className="font-semibold text-foreground">
                                {c.name} ({c.customTitle || c.role})
                              </p>
                              <p className="tabular-nums text-muted-foreground">
                                {c.callNumber} · {c.dutyHours}
                              </p>
                            </div>
                          </div>
                          <StatusPill status={c.status} />
                        </div>
                      ))}
                    </div>
                  </Card>
                ),
              },
            ]}
          />
        )}
      </div>

      <BottomSheet open={staffOpen} onClose={() => setStaffOpen(false)} title="Add Staff Contact">
        <form onSubmit={handleAddStaff} className="space-y-3.5">
          <InputField id="st-name" name="name" label="Name" placeholder="e.g. Ramesh Kumar" value={stName} onValueChange={setStName} required />
          <SelectField
            id="st-role"
            name="role"
            label="Role"
            value={stRole}
            onValueChange={setStRole}
            items={[
              { value: "WARDEN", label: "WARDEN" },
              { value: "OWNER", label: "OWNER" },
              { value: "COOK", label: "COOK" },
              { value: "HOUSEKEEPING", label: "HOUSEKEEPING" },
              { value: "SECURITY", label: "SECURITY" },
              { value: "ELECTRICIAN", label: "ELECTRICIAN" },
              { value: "PLUMBER", label: "PLUMBER" },
              { value: "OTHER", label: "OTHER" },
            ]}
          />
          <InputField id="st-phone" name="callNumber" label="Phone Number" placeholder="e.g. 9876543210" value={stPhone} onValueChange={setStPhone} required />
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel className="mb-1 block text-xs font-semibold text-foreground">
                Duty Start
              </FieldLabel>
              <TimeInput
                value={stStartTime}
                onValueChange={(v) => setStStartTime(v || "09:00")}
                className="tabular-nums flex min-h-[44px] items-center rounded-xl border border-border bg-surface px-3 text-sm"
              />
            </Field>
            <Field>
              <FieldLabel className="mb-1 block text-xs font-semibold text-foreground">
                Duty End
              </FieldLabel>
              <TimeInput
                value={stEndTime}
                onValueChange={(v) => setStEndTime(v || "21:00")}
                className="tabular-nums flex min-h-[44px] items-center rounded-xl border border-border bg-surface px-3 text-sm"
              />
            </Field>
          </div>
          <Button type="submit" loading={staffSaving} className="w-full">Save Contact</Button>
        </form>
      </BottomSheet>

      <BottomSheet open={wardenOpen} onClose={() => setWardenOpen(false)} title="Create Warden Account">
        <form onSubmit={handleAddWarden} className="space-y-3.5">
          <InputField id="w-name" name="name" label="Warden Name" placeholder="e.g. Suresh Verma" value={wName} onValueChange={setWName} required />
          <InputField
            id="w-phone"
            name="phone"
            label="10-Digit Mobile"
            placeholder="e.g. 9876543210"
            maxLength={10}
            inputMode="numeric"
            value={wPhone}
            onValueChange={(v) => setWPhone(String(v).replace(/\D/g, "").slice(0, 10))}
            required
          />
          <InputField id="w-email" name="email" label="Email (optional)" type="email" placeholder="e.g. warden@example.com" value={wEmail} onValueChange={setWEmail} />
          <PasswordField
            id="w-pin"
            name="pin"
            label="4-Digit PIN"
            placeholder="Enter 4-digit PIN"
            maxLength={4}
            inputMode="numeric"
            value={wPin}
            onValueChange={(v) => setWPin(String(v).replace(/\D/g, "").slice(0, 4))}
            required
          />
          <Button type="submit" loading={wardenSaving} className="w-full">Create Warden Account</Button>
        </form>
      </BottomSheet>
      <BottomSheet
        open={Boolean(assignWardenTarget)}
        onClose={() => setAssignWardenTarget(null)}
        title={assignWardenTarget ? `Building Access — ${assignWardenTarget.name}` : "Building Access"}
        subtitle="Leave all unchecked to allow access to every PG building."
      >
        <form onSubmit={handleSaveWardenBuildings} className="space-y-3">
          {buildings.map((b) => {
            const checked = assignBuildingIds.includes(b._id);
            return (
              <SwitchField
                key={b._id}
                label={`${b.code} — ${b.name}`}
                description={`${b.totalFloors} floor(s) · ${b.stats?.totalRooms || 0} rooms`}
                checked={checked}
                onCheckedChange={(on) => {
                  setAssignBuildingIds((prev) =>
                    on ? [...new Set([...prev, b._id])] : prev.filter((id) => id !== b._id)
                  );
                }}
              />
            );
          })}
          <Button type="submit" loading={assignSaving} className="w-full">
            Save Building Access
          </Button>
        </form>
      </BottomSheet>

      <SoftDeleteAccountSheet
        account={deleteWardenTarget}
        open={Boolean(deleteWardenTarget)}
        onClose={() => setDeleteWardenTarget(null)}
        onDeleted={loadAll}
      />

      <ConfirmDialog
        open={Boolean(toggleWardenTarget)}
        onClose={() => setToggleWardenTarget(null)}
        onConfirm={toggleWardenStatus}
        loading={togglingWarden}
        variant={toggleWardenTarget?.status === "ACTIVE" ? "danger" : "primary"}
        confirmLabel={
          toggleWardenTarget?.status === "ACTIVE" ? "Deactivate Warden" : "Reactivate Warden"
        }
        title={
          toggleWardenTarget
            ? `${toggleWardenTarget.status === "ACTIVE" ? "Deactivate" : "Reactivate"} ${toggleWardenTarget.name}?`
            : "Update Warden Status"
        }
        message={
          toggleWardenTarget?.status === "ACTIVE"
            ? "This prevents the warden from signing in until reactivated. Historical payments and logs remain intact."
            : "This restores sign-in access for this warden."
        }
      />
    </>
  );
}
