"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Save, Shield } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAvatar,
  AppTimeline,
  Button,
  Card,
  ErrorState,
  FileInputField,
  InputField,
  PasswordField,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import { tenantProfileSchema, validateSchema } from "@/lib/clientValidation.js";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

export default function TenantProfilePage() {
  const { showToast } = useToast();
  const [user, setUser] = useState(null);
  const [stays, setStays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);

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

  const loadProfile = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    apiFetch("/api/auth/me")
      .then((me) => apiFetch(`/api/tenants/${me.user._id}`))
      .then((res) => {
        const t = res.tenant;
        setUser(t);
        setStays(res.stays || []);
        setEmail(t.email || "");
        setOccupation(t.occupation || "");
        setGuardianName(t.guardianName || "");
        setGuardianPhone(t.guardianPhone || "");
        setPermanentAddress(t.permanentAddress || "");
      })
      .catch((err) => setLoadError(err.message || "Could not load your profile."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSave = async (e) => {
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
      showToast("Profile & KYC updated securely");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="space-y-4">
        <PageHeader
          title="Profile & KYC"
          description="Keep your emergency guardian contact, email, and KYC verification up to date"
        />

        {loading ? (
          <SkeletonCard lines={5} />
        ) : loadError || !user ? (
          <ErrorState
            title="Could not load profile"
            message={loadError || "Unable to fetch your profile details."}
            onRetry={loadProfile}
          />
        ) : (
          <>
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <AppAvatar name={user.name} src={user.profilePhotoUrl} sizeClass="h-12 w-12" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-foreground">{user.name}</h2>
                    <p className="tabular-nums text-xs text-muted-foreground">
                      {user.phone} · Room {user.roomNumber || "-"} Bed {user.bedNumber || "-"}
                      {user.roomType ? ` · ${user.roomType === "AC" ? "AC" : "Non-AC"}` : ""}
                    </p>
                  </div>
                </div>
                <StatusPill
                  status={user.policeVerificationStatus}
                  label={`KYC: ${user.policeVerificationStatus}`}
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-background p-3 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-muted-foreground">Monthly Rent</span>
                  <p className="tabular-nums font-bold text-foreground">
                    {formatINR(user.monthlyRent)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Security Deposit</span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <p className="tabular-nums font-bold text-foreground">
                      {formatINR(user.securityDeposit)}
                    </p>
                    {user.depositStatus && user.depositStatus !== "NOT_APPLICABLE" && (
                      <StatusPill status={user.depositStatus} />
                    )}
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground">Joined</span>
                  <p className="tabular-nums font-semibold text-foreground">
                    {formatDateDDMMMYYYY(user.joiningDate)}
                  </p>
                </div>
              </div>
            </Card>

            <Card>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <InputField
                    id="prof-email"
                    name="email"
                    label="Email (used for rent alerts & PIN recovery)"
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
                    value={occupation}
                    error={profileErrors.occupation}
                    onValueChange={(v) => {
                      setProfileErrors((prev) => ({ ...prev, occupation: undefined }));
                      setOccupation(v);
                    }}
                  />
                  <InputField
                    id="prof-gname"
                    name="guardianName"
                    label="Guardian Name"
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
                </div>

                <InputField
                  id="prof-addr"
                  name="permanentAddress"
                  label="Permanent Address"
                  value={permanentAddress}
                  error={profileErrors.permanentAddress}
                  onValueChange={(v) => {
                    setProfileErrors((prev) => ({ ...prev, permanentAddress: undefined }));
                    setPermanentAddress(v);
                  }}
                />

                <div className="space-y-3 rounded-xl border border-border bg-background p-3.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                    <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>KYC Verification (Encrypted &amp; Restricted to Owner)</span>
                  </div>
                  {user.kycIdMasked && (
                    <p className="tabular-nums text-xs text-muted-foreground">
                      Saved ID: <span className="font-semibold">{user.kycIdMasked}</span>
                    </p>
                  )}
                  {user.kycDocUrl && (
                    <a
                      href={user.kycDocUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center text-xs font-semibold text-primary hover:underline"
                    >
                      View Uploaded KYC Document
                    </a>
                  )}
                  <InputField
                    id="prof-kyc-num"
                    name="kycIdNumber"
                    label="Update Govt ID Number (Aadhaar / Passport / DL)"
                    helper="Only fill if replacing your current ID"
                    placeholder="Enter only if updating"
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
                </div>

                <Button type="submit" loading={saving} className="w-full sm:w-auto">
                  <Save className="h-4 w-4" aria-hidden="true" />
                  Save Changes
                </Button>
              </form>
            </Card>

            <Card id="security-pin" className="scroll-mt-20">
              <form onSubmit={handleChangePin} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Change 4-Digit Login PIN</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Updating your PIN automatically signs out any other devices logged into your account.
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <PasswordField
                    id="ch-curr-pin"
                    name="currentPin"
                    label="Current PIN"
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="current-password"
                    pattern="[0-9]*"
                    value={currentPin}
                    onValueChange={(v) => {
                      setPinError("");
                      setCurrentPin(String(v).replace(/\D/g, "").slice(0, 4));
                    }}
                    required
                  />
                  <PasswordField
                    id="ch-new-pin"
                    name="newPin"
                    label="New PIN"
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="new-password"
                    pattern="[0-9]*"
                    value={newPin}
                    onValueChange={(v) => {
                      setPinError("");
                      setNewPin(String(v).replace(/\D/g, "").slice(0, 4));
                    }}
                    required
                  />
                  <PasswordField
                    id="ch-conf-pin"
                    name="confirmNewPin"
                    label="Confirm New PIN"
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="new-password"
                    pattern="[0-9]*"
                    value={confirmNewPin}
                    onValueChange={(v) => {
                      setPinError("");
                      setConfirmNewPin(String(v).replace(/\D/g, "").slice(0, 4));
                    }}
                    required
                  />
                </div>
                {pinError && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {pinError}
                  </p>
                )}
                <Button type="submit" variant="secondary" loading={changingPin} className="w-full sm:w-auto">
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  Update PIN
                </Button>
              </form>
            </Card>

            {stays.length > 0 && (
              <Card>
                <h2 className="mb-3 font-display text-sm font-bold text-foreground">Stay History</h2>
                <AppTimeline
                  ariaLabel="Stay history"
                  items={stays.map((st) => ({
                    id: st._id,
                    title: `Room ${st.roomNumber} · Bed ${st.bedNumber}`,
                    time: `${formatDateDDMMMYYYY(st.checkInDate)} – ${
                      st.checkOutDate ? formatDateDDMMMYYYY(st.checkOutDate) : "Present"
                    }`,
                    description: `Monthly Rent: ${formatINR(st.monthlyRent)}`,
                    trailing: <StatusPill status={st.status} />,
                  }))}
                />
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}
