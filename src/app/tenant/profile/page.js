"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, KeyRound, Mail, Phone, Save, Shield, UserCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAvatar,
  AppTimeline,
  BottomSheet,
  Button,
  Card,
  ErrorState,
  FileInputField,
  InputField,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  FeedSkeleton,
  GroupedListRow,
  GroupedListSection,
  MediaPreviewSheet,
  PinBoxInput,
  PullToRefresh,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { tenantProfileSchema, validateSchema } from "@/lib/clientValidation.js";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

export default function TenantProfilePage() {
  const { showToast } = useToast();
  const [user, setUser] = useState(null);
  const [stays, setStays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);

  const [editSheet, setEditSheet] = useState(null); // "personal" | "guardian" | "kyc" | "pin" | null
  const [previewDoc, setPreviewDoc] = useState(null);

  const [email, setEmail] = useState("");
  const [occupation, setOccupation] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [permanentAddress, setPermanentAddress] = useState("");
  const [kycIdNumber, setKycIdNumber] = useState("");
  const [kycFile, setKycFile] = useState(null);
  const [profileErrors, setProfileErrors] = useState({});

  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmNewPin, setConfirmNewPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [changingPin, setChangingPin] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const me = await apiFetch("/api/auth/me");
      const res = await apiFetch(`/api/tenants/${me.user._id}`);
      const t = res.tenant;
      setUser(t);
      setStays(res.stays || []);
      setEmail(t.email || "");
      setOccupation(t.occupation || "");
      setGuardianName(t.guardianName || "");
      setGuardianPhone(t.guardianPhone || "");
      setPermanentAddress(t.permanentAddress || "");
    } catch (err) {
      setLoadError(err.message || "Could not load your profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // Open PIN sheet when navigated via #security-pin anchor
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#security-pin") {
      setEditSheet("pin");
    }
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!user?._id) return;
    const check = validateSchema(tenantProfileSchema, {
      email: email.trim(),
      occupation: occupation.trim(),
      guardianName: guardianName.trim(),
      guardianPhone: guardianPhone.trim(),
      permanentAddress: permanentAddress.trim(),
    });
    if (!check.valid) {
      setProfileErrors(check.errors);
      showToast(Object.values(check.errors)[0], "error");
      return;
    }
    setProfileErrors({});
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("email", email);
      fd.append("occupation", occupation);
      fd.append("guardianName", guardianName);
      fd.append("guardianPhone", guardianPhone);
      fd.append("permanentAddress", permanentAddress);
      if (kycIdNumber.trim()) fd.append("kycIdNumber", kycIdNumber.trim());
      if (kycFile) fd.append("kycDocument", kycFile);

      const res = await apiFetch(`/api/tenants/${user._id}`, {
        method: "PATCH",
        body: fd,
      });
      setUser(res.tenant);
      setKycIdNumber("");
      setKycFile(null);
      setEditSheet(null);
      showToast("Profile updated securely");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePin = async (e) => {
    e.preventDefault();
    setPinError("");
    if (currentPin.length !== 4 || newPin.length !== 4) {
      setPinError("Both current and new PIN must be exactly 4 digits.");
      return;
    }
    if (newPin !== confirmNewPin) {
      setPinError("New PIN and confirmation do not match.");
      return;
    }
    if (currentPin === newPin) {
      setPinError("New PIN must be different from your current PIN.");
      return;
    }
    setChangingPin(true);
    try {
      const res = await apiFetch("/api/auth/pin-change", {
        method: "POST",
        body: { currentPin, newPin },
      });
      setCurrentPin("");
      setNewPin("");
      setConfirmNewPin("");
      setEditSheet(null);
      showToast(
        res?.revokedOtherSessions > 0
          ? `PIN updated. Signed out ${res.revokedOtherSessions} other device(s).`
          : "PIN updated successfully."
      );
    } catch (err) {
      setPinError(err.message);
      showToast(err.message, "error");
    } finally {
      setChangingPin(false);
    }
  };

  return (
    <PullToRefresh onRefresh={loadProfile}>
      <div className="mx-auto max-w-2xl space-y-5">
        <PageHeader
          title="Profile & KYC"
          description="Keep your emergency guardian contact, email, and KYC verification up to date"
        />

        {loading ? (
          <FeedSkeleton rows={5} withChips={false} />
        ) : loadError || !user ? (
          <ErrorState
            title="Could not load profile"
            message={loadError || "Unable to fetch your profile details."}
            onRetry={loadProfile}
          />
        ) : (
          <>
            {/* Sleek Profile Header Card */}
            <div className="overflow-hidden rounded-3xl border border-border/80 bg-surface shadow-card">
              <div className="flex items-center gap-3.5 p-4 sm:p-5">
                <AppAvatar
                  name={user.name}
                  src={user.profilePhotoUrl}
                  sizeClass="h-14 w-14 rounded-2xl"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate font-display text-lg font-bold text-foreground">
                      {user.name}
                    </h2>
                    <StatusPill
                      status={user.policeVerificationStatus}
                      label={`KYC ${user.policeVerificationStatus}`}
                      className="h-5 px-2 text-[10px]"
                    />
                  </div>
                  <p className="tabular-nums mt-0.5 text-xs text-muted-foreground">
                    {user.phone} · Rm {user.roomNumber || "-"} Bed {user.bedNumber || "-"}
                    {user.roomType ? ` · ${user.roomType === "AC" ? "AC" : "Non-AC"}` : ""}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 divide-x divide-border/70 border-t border-border/70 bg-background/60 py-3 text-center">
                <div className="px-2">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Rent
                  </span>
                  <p className="tabular-nums mt-0.5 text-xs font-bold text-foreground">
                    {formatINR(user.monthlyRent)}
                  </p>
                </div>
                <div className="px-2">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Deposit
                  </span>
                  <p className="tabular-nums mt-0.5 text-xs font-bold text-success">
                    {formatINR(user.securityDeposit)}
                  </p>
                </div>
                <div className="px-2">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Joined
                  </span>
                  <p className="tabular-nums mt-0.5 text-xs font-bold text-foreground">
                    {formatDateDDMMMYYYY(user.joiningDate)}
                  </p>
                </div>
              </div>
            </div>

            {/* Grouped Editable Settings Rows (replaces wall of 9 inputs) */}
            <GroupedListSection title="Personal Details">
              <GroupedListRow
                onClick={() => setEditSheet("personal")}
                icon={Mail}
                iconTint="bg-info-soft text-info"
                title="Contact & Occupation"
                subtitle={[user.email || "Add email", user.occupation || "Add occupation"]
                  .filter(Boolean)
                  .join(" · ")}
              />
              <GroupedListRow
                onClick={() => setEditSheet("guardian")}
                icon={UserCheck}
                iconTint="bg-success-soft text-success"
                title="Emergency Guardian"
                subtitle={
                  user.guardianName
                    ? `${user.guardianName} · ${user.guardianPhone || "No phone"}`
                    : "Add guardian contact"
                }
              />
            </GroupedListSection>

            <GroupedListSection title="Verification & Security">
              <GroupedListRow
                onClick={() => setEditSheet("kyc")}
                icon={Shield}
                iconTint="bg-primary-soft text-primary"
                title="KYC Document"
                subtitle={
                  user.kycIdMasked
                    ? `Saved ID: ${user.kycIdMasked}`
                    : "Upload Aadhaar, Passport or DL"
                }
                trailing={
                  <StatusPill
                    status={user.policeVerificationStatus}
                    className="h-5 px-2 text-[10px]"
                  />
                }
              />
              {user.kycDocUrl && (
                <GroupedListRow
                  onClick={() =>
                    setPreviewDoc({
                      src: user.kycDocUrl,
                      title: "KYC Document",
                      subtitle: user.kycIdMasked || user.name,
                    })
                  }
                  icon={Eye}
                  iconTint="bg-muted text-foreground"
                  title="Preview Uploaded KYC"
                  subtitle="View your encrypted ID document"
                />
              )}
              <div id="security-pin" className="scroll-mt-20">
                <GroupedListRow
                  onClick={() => setEditSheet("pin")}
                  icon={KeyRound}
                  iconTint="bg-warning-soft text-warning"
                  title="Change 4-Digit Login PIN"
                  subtitle="Signs out other devices automatically"
                />
              </div>
            </GroupedListSection>

            {stays.length > 0 && (
              <Card>
                <h2 className="mb-3 font-display text-sm font-bold text-foreground">
                  Stay History
                </h2>
                <AppTimeline
                  ariaLabel="Stay history"
                  items={stays.map((st) => ({
                    id: st._id,
                    title: `Room ${st.roomNumber} · Bed ${st.bedNumber}`,
                    time: `${formatDateDDMMMYYYY(st.checkInDate)} – ${
                      st.checkOutDate ? formatDateDDMMMYYYY(st.checkOutDate) : "Present"
                    }`,
                    description: `Monthly Rent: ${formatINR(st.monthlyRent)}`,
                    trailing: <StatusPill status={st.status} className="h-5 px-2 text-[10px]" />,
                  }))}
                />
              </Card>
            )}
          </>
        )}
      </div>

      {/* Personal & Occupation Edit Sheet */}
      <BottomSheet
        open={editSheet === "personal"}
        onClose={() => setEditSheet(null)}
        title="Contact & Occupation"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <InputField
            id="prof-email"
            name="email"
            label="Email (for rent alerts & PIN recovery)"
            placeholder="e.g. name@example.com"
            type="email"
            autoComplete="email"
            value={email}
            error={profileErrors.email}
            onValueChange={(v) => {
              setProfileErrors((prev) => ({ ...prev, email: undefined }));
              setEmail(v);
            }}
          />
          <InputField
            id="prof-occ"
            name="occupation"
            label="Occupation / College / Company"
            placeholder="e.g. Software Engineer at TCS"
            value={occupation}
            error={profileErrors.occupation}
            onValueChange={(v) => {
              setProfileErrors((prev) => ({ ...prev, occupation: undefined }));
              setOccupation(v);
            }}
          />
          <InputField
            id="prof-addr"
            name="permanentAddress"
            label="Permanent Address"
            placeholder="House no, street, city, state"
            value={permanentAddress}
            error={profileErrors.permanentAddress}
            onValueChange={(v) => {
              setProfileErrors((prev) => ({ ...prev, permanentAddress: undefined }));
              setPermanentAddress(v);
            }}
          />
          <SheetFooterBar>
            <Button type="submit" loading={saving} className="w-full">
              <Save className="h-4 w-4" aria-hidden="true" />
              Save Changes
            </Button>
          </SheetFooterBar>
        </form>
      </BottomSheet>

      {/* Guardian Edit Sheet */}
      <BottomSheet
        open={editSheet === "guardian"}
        onClose={() => setEditSheet(null)}
        title="Emergency Guardian"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <InputField
            id="prof-gname"
            name="guardianName"
            label="Guardian Name"
            placeholder="Parent or guardian full name"
            value={guardianName}
            error={profileErrors.guardianName}
            onValueChange={(v) => {
              setProfileErrors((prev) => ({ ...prev, guardianName: undefined }));
              setGuardianName(v);
            }}
          />
          <InputField
            id="prof-gphone"
            name="guardianPhone"
            label="Guardian Mobile"
            placeholder="10-digit mobile number"
            type="tel"
            autoComplete="tel"
            inputMode="numeric"
            maxLength={10}
            value={guardianPhone}
            error={profileErrors.guardianPhone}
            onValueChange={(v) => {
              setProfileErrors((prev) => ({ ...prev, guardianPhone: undefined }));
              setGuardianPhone(String(v).replace(/\D/g, "").slice(0, 10));
            }}
          />
          {guardianPhone && (
            <a
              href={`tel:${guardianPhone}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Test call {guardianPhone}
            </a>
          )}
          <SheetFooterBar>
            <Button type="submit" loading={saving} className="w-full">
              <Save className="h-4 w-4" aria-hidden="true" />
              Save Guardian
            </Button>
          </SheetFooterBar>
        </form>
      </BottomSheet>

      {/* KYC Update Sheet */}
      <BottomSheet
        open={editSheet === "kyc"}
        onClose={() => setEditSheet(null)}
        title="Update KYC Verification"
        subtitle="Encrypted & visible only to the Property Owner"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          {user?.kycIdMasked && (
            <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              Current ID: <strong className="tabular-nums text-foreground">{user.kycIdMasked}</strong>
            </p>
          )}
          <InputField
            id="prof-kyc-num"
            name="kycIdNumber"
            label="New Govt ID Number (optional)"
            placeholder="Aadhaar / Passport / DL"
            value={kycIdNumber}
            onValueChange={setKycIdNumber}
          />
          <FileInputField
            id="prof-kyc-doc"
            name="kycDocument"
            label="Upload ID Document (PDF / JPG / PNG)"
            accept="image/*,application/pdf"
            onFileChange={setKycFile}
          />
          <SheetFooterBar>
            <Button type="submit" loading={saving} className="w-full">
              <Shield className="h-4 w-4" aria-hidden="true" />
              Update KYC
            </Button>
          </SheetFooterBar>
        </form>
      </BottomSheet>

      {/* Change PIN Sheet */}
      <BottomSheet
        open={editSheet === "pin"}
        onClose={() => setEditSheet(null)}
        title="Change 4-Digit PIN"
        subtitle="Other logged-in devices will be signed out."
      >
        <form onSubmit={handleChangePin} className="space-y-4">
          <PinBoxInput
            id="ch-curr-pin"
            name="currentPin"
            label="Current PIN"
            value={currentPin}
            masked
            onValueChange={(v) => {
              setPinError("");
              setCurrentPin(v);
            }}
            required
          />
          <PinBoxInput
            id="ch-new-pin"
            name="newPin"
            label="New PIN"
            value={newPin}
            masked
            onValueChange={(v) => {
              setPinError("");
              setNewPin(v);
            }}
            required
          />
          <PinBoxInput
            id="ch-conf-pin"
            name="confirmNewPin"
            label="Confirm New PIN"
            value={confirmNewPin}
            masked
            onValueChange={(v) => {
              setPinError("");
              setConfirmNewPin(v);
            }}
            required
          />
          {pinError && (
            <p role="alert" className="text-xs font-medium text-danger">
              {pinError}
            </p>
          )}
          <SheetFooterBar>
            <Button type="submit" loading={changingPin} className="w-full">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              Update PIN
            </Button>
          </SheetFooterBar>
        </form>
      </BottomSheet>

      <MediaPreviewSheet
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        src={previewDoc?.src}
        title={previewDoc?.title}
        subtitle={previewDoc?.subtitle}
      />
    </PullToRefresh>
  );
}
