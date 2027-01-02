"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/keyframery/alert";
import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperList,
  StepperNext,
  StepperPanel,
  StepperPrevious,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from "@ui-sdk/react/stepper";
import { CheckIcon } from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  onboardingGuardianSchema,
  onboardingIdentitySchema,
  onboardTenantSchema,
  validateSchema,
} from "@/lib/clientValidation.js";
import {
  AppProgress,
  AppSegmentedControl,
  Button,
  DatePickerField,
  InputField,
  NumberField,
  PasswordField,
  RadioGroupField,
  SwitchField,
} from "@/components/ui/Primitives.jsx";
import { getTodayIstInputValue } from "@/lib/clientFormat.js";

const STEPS = [
  { value: "identity", title: "Identity" },
  { value: "guardian", title: "Guardian" },
  { value: "billing", title: "Billing" },
];

export function OnboardingStepperForm({ bed, busy, onSubmit, actorRole = "OWNER" }) {
  const { showToast } = useToast();
  const [step, setStep] = useState("identity");
  const [errors, setErrors] = useState({});
  const [name, setName] = useState(bed?.reservedForName || "");
  const [phone, setPhone] = useState(bed?.reservedForPhone || "");
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");

  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [permanentAddress, setPermanentAddress] = useState("");

  const suggestedRentRupees = bed?.baseRent > 0 ? Math.round(bed.baseRent / 100) : 0;
  const [joiningDate, setJoiningDate] = useState(getTodayIstInputValue());
  const [billingCycleType, setBillingCycleType] = useState("ROLLING_ANNIVERSARY");
  const [graceDays, setGraceDays] = useState(5);
  const [fixedBillingDay, setFixedBillingDay] = useState(1);
  const [monthlyRentRupees, setMonthlyRentRupees] = useState(
    suggestedRentRupees > 0 ? String(suggestedRentRupees) : ""
  );
  const [collectDeposit, setCollectDeposit] = useState(true);
  const [securityDepositRupees, setSecurityDepositRupees] = useState(
    suggestedRentRupees > 0 ? String(suggestedRentRupees) : ""
  );
  const [depositCollectedNow, setDepositCollectedNow] = useState(true);
  const [depositPaymentMode, setDepositPaymentMode] = useState("UPI");
  const [depositReceivedBy, setDepositReceivedBy] = useState(
    actorRole === "WARDEN" ? "WARDEN" : "OWNER"
  );
  const [depositPaymentRef, setDepositPaymentRef] = useState("");
  const [depositTerms, setDepositTerms] = useState("");
  const [advanceAdjustedRupees, setAdvanceAdjustedRupees] = useState(
    String((bed?.reservedAdvanceAmount || 0) / 100)
  );
  const [initialPaymentStatus, setInitialPaymentStatus] = useState("UNPAID");
  const [initialPaymentMode, setInitialPaymentMode] = useState("UPI");
  const [initialPaymentReceivedBy, setInitialPaymentReceivedBy] = useState("OWNER");
  const [initialPaymentAmountRupees, setInitialPaymentAmountRupees] = useState("");
  const [initialPaymentUtr, setInitialPaymentUtr] = useState("");

  useEffect(() => {
    apiFetch("/api/settings")
      .then((res) => {
        const s = res?.settings;
        if (!s) return;
        const enabled = s.securityDepositEnabled !== false;
        if (s.defaultBillingCycleType) setBillingCycleType(s.defaultBillingCycleType);
        if (s.paymentGraceDays !== undefined) setGraceDays(Number(s.paymentGraceDays));
        if (s.fixedBillingDay) setFixedBillingDay(Number(s.fixedBillingDay));
        const months = Number(s.defaultSecurityDepositMonths ?? 1);
        const rentRupees = (bed?.baseRent || 850000) / 100;
        if (!enabled || months <= 0) {
          setCollectDeposit(false);
          setSecurityDepositRupees(String(Math.round(rentRupees * Math.max(1, months))));
        } else {
          setCollectDeposit(true);
          setSecurityDepositRupees(String(Math.round(rentRupees * months)));
        }
      })
      .catch(() => {});
  }, [bed?.baseRent]);

  const stepIndex = STEPS.findIndex((s) => s.value === step);
  const progressPct = Math.round(((stepIndex + 1) / STEPS.length) * 100);

  const validateCurrentStep = (targetStep) => {
    if (targetStep === "identity") {
      return validateSchema(onboardingIdentitySchema, {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        pin: pin.trim(),
      });
    }
    if (targetStep === "guardian") {
      return validateSchema(onboardingGuardianSchema, {
        guardianName: guardianName.trim(),
        guardianPhone: guardianPhone.trim(),
        permanentAddress: permanentAddress.trim(),
      });
    }
    return { valid: true, errors: {} };
  };

  const handleNextStep = (e) => {
    e?.preventDefault?.();
    const check = validateCurrentStep(step);
    if (!check.valid) {
      setErrors(check.errors);
      showToast(Object.values(check.errors)[0], "error");
      return;
    }
    setErrors({});
    setStep(step === "identity" ? "guardian" : "billing");
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    // Prevent pressing Enter on Step 1/2 from submitting prematurely
    if (step !== "billing") {
      handleNextStep();
      return;
    }
    const payload = {
      bedId: bed._id,
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim(),
      pin: pin.trim(),
      guardianName: guardianName.trim(),
      guardianPhone: guardianPhone.trim(),
      permanentAddress: permanentAddress.trim(),
      joiningDate,
      monthlyRentRupees: Number(monthlyRentRupees),
      collectDeposit,
      securityDepositRupees: collectDeposit ? Number(securityDepositRupees || 0) : 0,
      depositCollectedNow: collectDeposit ? depositCollectedNow : false,
      depositPaymentMode,
      depositReceivedBy: actorRole === "WARDEN" ? "WARDEN" : depositReceivedBy,
      depositPaymentRef: depositPaymentRef.trim(),
      depositTerms: collectDeposit ? depositTerms.trim() : "",
      billingCycleType,
      advanceAdjustedRupees: Number(advanceAdjustedRupees || 0),
      initialPaymentStatus,
      initialPaymentMode,
      initialPaymentReceivedBy,
      initialPaymentAmountRupees:
        initialPaymentStatus === "PARTIAL" ? Number(initialPaymentAmountRupees || 0) : undefined,
      initialPaymentUtr: initialPaymentUtr.trim(),
    };
    const check = validateSchema(onboardTenantSchema, payload);
    if (!check.valid) {
      setErrors(check.errors);
      const idFields = ["name", "phone", "email", "pin"];
      const guardFields = ["guardianName", "guardianPhone", "permanentAddress"];
      if (idFields.some((k) => check.errors[k])) setStep("identity");
      else if (guardFields.some((k) => check.errors[k])) setStep("guardian");
      showToast(Object.values(check.errors)[0], "error");
      return;
    }
    setErrors({});
    onSubmit(payload);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <AppProgress label={`Step ${stepIndex + 1} of ${STEPS.length}`} value={progressPct} max={100} />

      <Stepper
        aria-label="Tenant Onboarding Steps"
        value={step}
        onValueChange={(next) => {
          if (!next) return;
          const nextIdx = STEPS.findIndex((s) => s.value === next);
          if (nextIdx > stepIndex) {
            const check = validateCurrentStep(step);
            if (!check.valid) {
              setErrors(check.errors);
              showToast(Object.values(check.errors)[0], "error");
              return;
            }
            setErrors({});
          }
          setStep(next);
        }}
        className="space-y-4"
      >
        <StepperList className="flex items-center justify-between gap-2">
          {STEPS.map((s, idx) => (
            <StepperItem key={s.value} value={s.value} className="flex flex-1 items-center gap-2">
              <StepperTrigger className="flex items-center gap-2 text-left">
                <StepperIndicator className="tabular-nums flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-background text-xs font-bold text-muted-foreground data-[active]:border-primary data-[active]:bg-primary data-[active]:text-white data-[completed]:border-success data-[completed]:bg-success data-[completed]:text-white">
                  {idx < stepIndex ? (
                    <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <span>{idx + 1}</span>
                  )}
                </StepperIndicator>
                <StepperTitle className="text-xs font-semibold text-foreground">
                  {s.title}
                </StepperTitle>
              </StepperTrigger>
              {idx < STEPS.length - 1 && (
                <StepperSeparator className="h-px flex-1 bg-border" />
              )}
            </StepperItem>
          ))}
        </StepperList>

        <StepperPanel value="identity" keepMounted className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <InputField
              id="ob-name"
              name="name"
              label="Full Name"
              placeholder="e.g., Rahul Sharma"
              value={name}
              error={errors.name}
              onValueChange={(v) => {
                setErrors((p) => ({ ...p, name: undefined }));
                setName(v);
              }}
              required
            />
            <InputField
              id="ob-phone"
              name="phone"
              label="10-Digit Mobile"
              placeholder="e.g., 9876543210"
              maxLength={10}
              inputMode="numeric"
              value={phone}
              error={errors.phone}
              onValueChange={(v) => {
                setErrors((p) => ({ ...p, phone: undefined }));
                setPhone(String(v).replace(/\D/g, "").slice(0, 10));
              }}
              required
            />
            <InputField
              id="ob-email"
              name="email"
              label="Email (for rent bills)"
              placeholder="e.g., rahul@gmail.com"
              type="email"
              value={email}
              error={errors.email}
              onValueChange={(v) => {
                setErrors((p) => ({ ...p, email: undefined }));
                setEmail(v);
              }}
            />
            <PasswordField
              id="ob-pin"
              name="pin"
              label="Initial 4-Digit PIN"
              placeholder="e.g., 1234"
              maxLength={4}
              inputMode="numeric"
              value={pin}
              error={errors.pin}
              onValueChange={(v) => {
                setErrors((p) => ({ ...p, pin: undefined }));
                setPin(String(v).replace(/\D/g, "").slice(0, 4));
              }}
              required
            />
          </div>
        </StepperPanel>

        <StepperPanel value="guardian" keepMounted className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <InputField
              id="ob-gname"
              name="guardianName"
              label="Guardian Name"
              placeholder="e.g., Suresh Sharma (Father)"
              value={guardianName}
              error={errors.guardianName}
              onValueChange={(v) => {
                setErrors((p) => ({ ...p, guardianName: undefined }));
                setGuardianName(v);
              }}
              required
            />
            <InputField
              id="ob-gphone"
              name="guardianPhone"
              label="Guardian Mobile"
              placeholder="e.g., 9876501234"
              maxLength={10}
              inputMode="numeric"
              value={guardianPhone}
              error={errors.guardianPhone}
              onValueChange={(v) => {
                setErrors((p) => ({ ...p, guardianPhone: undefined }));
                setGuardianPhone(String(v).replace(/\D/g, "").slice(0, 10));
              }}
              required
            />
          </div>
          <InputField
            id="ob-addr"
            name="permanentAddress"
            label="Permanent Address"
            placeholder="House no., street, city, state, PIN"
            value={permanentAddress}
            error={errors.permanentAddress}
            onValueChange={(v) => {
              setErrors((p) => ({ ...p, permanentAddress: undefined }));
              setPermanentAddress(v);
            }}
            required
          />
        </StepperPanel>

        <StepperPanel value="billing" keepMounted className="space-y-3">
          <DatePickerField
            id="ob-join"
            name="joiningDate"
            label="Joining Date"
            value={joiningDate}
            onValueChange={setJoiningDate}
            required
          />

          <RadioGroupField
            label="Billing Policy"
            name="billingCycleType"
            value={billingCycleType}
            onValueChange={setBillingCycleType}
            options={[
              {
                value: "ROLLING_ANNIVERSARY",
                label: "Same Day Next Month",
                description: "e.g., 15 Jan → 15 Feb",
              },
              {
                value: "FIXED_FIRST",
                label: "Fixed 1st",
                description: "Auto pro-rata first bill",
              },
            ]}
          />

          {/* Live Billing Preview */}
          {(() => {
            if (!joiningDate || !/^\d{4}-\d{2}-\d{2}$/.test(joiningDate)) return null;
            const [y, m, d] = joiningDate.split("-").map(Number);
            const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
            const daysIn = (yr, mo) => new Date(Date.UTC(yr, mo, 0)).getUTCDate();
            const fmt = (dt) =>
              `${String(dt.getUTCDate()).padStart(2, "0")} ${months[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
            const start = new Date(Date.UTC(y, m - 1, d));
            const rentR = Number(monthlyRentRupees || 0);
            let end;
            let nextEmail;
            let firstAmt = rentR;
            let note = "";
            if (billingCycleType === "ROLLING_ANNIVERSARY") {
              const nm = m === 12 ? 1 : m + 1;
              const ny = m === 12 ? y + 1 : y;
              const clamped = Math.min(d, daysIn(ny, nm));
              nextEmail = new Date(Date.UTC(ny, nm - 1, clamped));
              end = new Date(nextEmail.getTime() - 86400000);
              note = "Full monthly cycle";
            } else {
              const fd = Math.min(Math.max(Number(fixedBillingDay || 1), 1), 28);
              const ny = d >= fd ? (m === 12 ? y + 1 : y) : y;
              const nm = d >= fd ? (m === 12 ? 1 : m + 1) : m;
              const pStartY = d >= fd ? y : m === 1 ? y - 1 : y;
              const pStartM = d >= fd ? m : m === 1 ? 12 : m - 1;
              const pStart = new Date(Date.UTC(pStartY, pStartM - 1, fd));
              nextEmail = new Date(Date.UTC(ny, nm - 1, fd));
              end = new Date(nextEmail.getTime() - 86400000);
              const totalDays = Math.round((end.getTime() - pStart.getTime()) / 86400000) + 1;
              const occDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
              if (d !== fd) {
                firstAmt = Math.round((rentR * occDays) / Math.max(1, totalDays));
                note = `Pro-rata ${occDays}/${totalDays} days`;
              } else {
                note = "Full monthly cycle";
              }
            }
            const due = new Date(start.getTime() + Math.max(0, Number(graceDays || 0)) * 86400000);
            return (
              <div className="space-y-1 rounded-xl border border-primary/15 bg-primary-soft/60 p-3 text-xs text-foreground">
                <p className="font-semibold">
                  First bill: <span className="tabular-nums">{fmt(start)} – {fmt(end)}</span> ·{" "}
                  <strong className="tabular-nums">₹{firstAmt.toLocaleString("en-IN")}</strong>{" "}
                  <span className="text-primary">({note})</span>
                </p>
                <p className="text-[11px] text-primary">
                  {initialPaymentStatus === "PAID"
                    ? "Marked Paid — ₹0 due shown in Tenant Portal."
                    : initialPaymentStatus === "PARTIAL"
                      ? `Partial paid — tenant will be asked to pay remaining balance.`
                      : `Due by ${fmt(due)} (${graceDays}d grace) — Tenant Portal will prompt to pay.`}{" "}
                  Next rent email on <strong className="tabular-nums">{fmt(nextEmail)}</strong>
                </p>
              </div>
            );
          })()}

          <div className="space-y-3 rounded-2xl border border-border bg-background/60 p-3.5">
            <SwitchField
              label="Collect Security Deposit for This Tenant"
              description="Tenant-specific — turn on/off regardless of PG default setting"
              checked={collectDeposit}
              onCheckedChange={(checked) => {
                setCollectDeposit(checked);
                if (checked && (!securityDepositRupees || Number(securityDepositRupees) <= 0)) {
                  setSecurityDepositRupees(suggestedRentRupees > 0 ? String(suggestedRentRupees) : "");
                }
              }}
            />
            {collectDeposit ? (
              <div className="space-y-3 border-t border-border/70 pt-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <NumberField
                    id="ob-dep"
                    name="securityDepositRupees"
                    label="Deposit Amount (INR)"
                    placeholder="e.g., 9000"
                    min={0}
                    step={500}
                    value={securityDepositRupees}
                    error={errors.securityDepositRupees}
                    onChange={(e) => {
                      setErrors((prev) => ({ ...prev, securityDepositRupees: undefined }));
                      setSecurityDepositRupees(e.target.value);
                    }}
                  />
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold text-foreground">
                      Deposit Status
                    </span>
                    <AppSegmentedControl
                      ariaLabel="Deposit collection timing"
                      value={depositCollectedNow ? "NOW" : "LATER"}
                      onValueChange={(v) => setDepositCollectedNow(v !== "LATER")}
                      className="w-full"
                      options={[
                        { value: "NOW", label: "Received Now" },
                        { value: "LATER", label: "Collect Later" },
                      ]}
                    />
                  </div>
                </div>

                {depositCollectedNow && (
                  <div className="space-y-3">
                    <RadioGroupField
                      label="Deposit Payment Mode"
                      name="depositPaymentMode"
                      value={depositPaymentMode}
                      onValueChange={setDepositPaymentMode}
                      options={[
                        { value: "UPI", label: "UPI" },
                        { value: "CASH", label: "Cash" },
                        { value: "BANK_TRANSFER", label: "Bank" },
                      ]}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      {actorRole !== "WARDEN" ? (
                        <RadioGroupField
                          label="Received By"
                          name="depositReceivedBy"
                          value={depositReceivedBy}
                          onValueChange={setDepositReceivedBy}
                          options={[
                            { value: "OWNER", label: "Owner" },
                            { value: "WARDEN", label: "Warden" },
                          ]}
                        />
                      ) : (
                        <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">
                          Received By: <strong className="text-foreground">WARDEN</strong>
                        </div>
                      )}
                      <InputField
                        id="ob-dep-ref"
                        name="depositPaymentRef"
                        label="Ref / UTR (optional)"
                        placeholder="Transaction reference"
                        value={depositPaymentRef}
                        onValueChange={setDepositPaymentRef}
                      />
                    </div>
                  </div>
                )}

                <InputField
                  id="ob-dep-terms"
                  name="depositTerms"
                  label="Agreed Refund Terms (optional)"
                  placeholder="e.g., Full refund after 30-day notice minus dues/damages"
                  value={depositTerms}
                  onValueChange={setDepositTerms}
                />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No security deposit will be held for this tenant (₹0).
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <NumberField
              id="ob-rent"
              name="monthlyRentRupees"
              label="Rent for This Tenant (INR)"
              placeholder="e.g., 8500"
              helper={
                suggestedRentRupees > 0
                  ? `Room suggestion: ₹${suggestedRentRupees.toLocaleString("en-IN")}`
                  : "Negotiated rent for this tenant"
              }
              min={500}
              step={100}
              value={monthlyRentRupees}
              error={errors.monthlyRentRupees}
              onChange={(e) => {
                setErrors((prev) => ({ ...prev, monthlyRentRupees: undefined }));
                setMonthlyRentRupees(e.target.value);
              }}
            />
            <NumberField
              id="ob-adv"
              name="advanceAdjustedRupees"
              label="Advance Adj."
              placeholder="0"
              min={0}
              step={100}
              value={advanceAdjustedRupees}
              error={errors.advanceAdjustedRupees}
              onChange={(e) => {
                setErrors((prev) => ({ ...prev, advanceAdjustedRupees: undefined }));
                setAdvanceAdjustedRupees(e.target.value);
              }}
            />
          </div>

          <div className="space-y-3 rounded-2xl border border-border bg-background/60 p-3.5">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-foreground">
                First Month Rent Received?
              </span>
              <AppSegmentedControl
                ariaLabel="First month rent payment status"
                value={initialPaymentStatus}
                onValueChange={(v) => setInitialPaymentStatus(v || "UNPAID")}
                className="w-full"
                options={[
                  { value: "UNPAID", label: "Unpaid" },
                  { value: "PAID", label: "Paid (Full)" },
                  { value: "PARTIAL", label: "Partial Paid" },
                ]}
              />
            </div>

            {initialPaymentStatus !== "UNPAID" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <RadioGroupField
                  label="Payment Mode"
                  name="initialPaymentMode"
                  value={initialPaymentMode}
                  onValueChange={setInitialPaymentMode}
                  options={[
                    { value: "UPI", label: "UPI" },
                    { value: "CASH", label: "Cash" },
                  ]}
                />
                <RadioGroupField
                  label="Received By"
                  name="initialPaymentReceivedBy"
                  value={initialPaymentReceivedBy}
                  onValueChange={setInitialPaymentReceivedBy}
                  options={[
                    { value: "OWNER", label: "Owner" },
                    { value: "WARDEN", label: "Warden" },
                  ]}
                />
                {initialPaymentStatus === "PARTIAL" && (
                  <NumberField
                    id="ob-initpaid"
                    name="initialPaymentAmountRupees"
                    label="Amount Received Now (INR)"
                    placeholder="e.g., 4000"
                    min={1}
                    step={1}
                    value={initialPaymentAmountRupees}
                    error={errors.initialPaymentAmountRupees}
                    onChange={(e) => {
                      setErrors((prev) => ({ ...prev, initialPaymentAmountRupees: undefined }));
                      setInitialPaymentAmountRupees(e.target.value);
                    }}
                  />
                )}
                {initialPaymentMode === "UPI" && (
                  <InputField
                    id="ob-initutr"
                    name="initialPaymentUtr"
                    label="12-Digit UTR (optional)"
                    placeholder="e.g., 435219876543"
                    inputMode="numeric"
                    maxLength={12}
                    value={initialPaymentUtr}
                    error={errors.initialPaymentUtr}
                    onValueChange={(v) => {
                      setErrors((prev) => ({ ...prev, initialPaymentUtr: undefined }));
                      setInitialPaymentUtr(String(v).replace(/\D/g, "").slice(0, 12));
                    }}
                  />
                )}
              </div>
            )}
          </div>
        </StepperPanel>

        <div className="sticky -bottom-5 -mx-5 mt-3 flex items-center justify-between gap-2.5 border-t border-border/80 bg-surface/95 px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] backdrop-blur-md [[data-keyboard-open=true]_&]:static [[data-keyboard-open=true]_&]:mx-0 [[data-keyboard-open=true]_&]:px-0 [[data-keyboard-open=true]_&]:pb-2 [[data-keyboard-open=true]_&]:backdrop-blur-none sm:-bottom-6 sm:-mx-6 sm:px-6 sm:pb-4">
          <StepperPrevious
            type="button"
            className="tap-press inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-40"
          >
            Back
          </StepperPrevious>

          {step !== "billing" ? (
            <Button
              key="onboarding-next-btn"
              type="button"
              onClick={handleNextStep}
              className="min-h-[44px] flex-1 sm:flex-initial"
            >
              Next Step
            </Button>
          ) : (
            <Button key="onboarding-submit-btn" type="submit" loading={busy} className="flex-1 sm:flex-initial">
              Complete Onboarding
            </Button>
          )}
        </div>
      </Stepper>
    </form>
  );
}
