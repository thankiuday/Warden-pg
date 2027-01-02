"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/keyframery/alert";
import { Badge } from "@/components/keyframery/badge";
import {
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  Wallet,
} from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  loginSchema,
  recoveryConfirmSchema,
  recoveryRequestSchema,
  validateSchema,
} from "@/lib/clientValidation.js";
import {
  BottomSheet,
  Button,
  InputField,
  OtpField,
} from "@/components/ui/Primitives.jsx";
import { PinBoxInput, SheetFooterBar, triggerHaptic } from "@/components/ui/mobile";

const ROLE_HOME = {
  OWNER: "/owner",
  WARDEN: "/warden",
  TENANT: "/tenant",
};

export default function LoginPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recStep, setRecStep] = useState(1);
  const [recPhone, setRecPhone] = useState("");
  const [recCode, setRecCode] = useState("");
  const [recNewPin, setRecNewPin] = useState("");
  const [recLoading, setRecLoading] = useState(false);
  const [recErrors, setRecErrors] = useState({});
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const t = setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const maskPhone = (p) => {
    const clean = String(p || "");
    if (clean.length < 4) return clean;
    return `${"•".repeat(Math.max(0, clean.length - 4))}${clean.slice(-4)}`;
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    const check = validateSchema(loginSchema, { phone: phone.trim(), pin: pin.trim() });
    if (!check.valid) {
      setFieldErrors(check.errors);
      triggerHaptic([15, 40, 15]);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        body: check.data,
      });
      triggerHaptic(12);
      showToast(`Welcome back, ${data.user.name}`);
      router.replace(ROLE_HOME[data.user.role] || "/tenant");
    } catch (err) {
      triggerHaptic([15, 40, 15]);
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const requestCodeForPhone = async (targetPhone) => {
    const check = validateSchema(recoveryRequestSchema, { phone: targetPhone.trim() });
    if (!check.valid) {
      setRecErrors(check.errors);
      return;
    }
    setRecErrors({});
    setRecLoading(true);
    try {
      await apiFetch("/api/auth/recovery/request", {
        method: "POST",
        body: check.data,
      });
      showToast("If an email is registered, a 6-digit code has been sent.", "info");
      setRecStep(2);
      setResendCooldown(60);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setRecLoading(false);
    }
  };

  const handleRequestCode = async (e) => {
    e.preventDefault();
    await requestCodeForPhone(recPhone);
  };

  const handleConfirmRecovery = async (e) => {
    e.preventDefault();
    const check = validateSchema(recoveryConfirmSchema, {
      phone: recPhone.trim(),
      code: recCode.trim(),
      newPin: recNewPin.trim(),
    });
    if (!check.valid) {
      setRecErrors(check.errors);
      return;
    }
    setRecErrors({});
    setRecLoading(true);
    try {
      await apiFetch("/api/auth/recovery/confirm", {
        method: "POST",
        body: check.data,
      });
      showToast("PIN updated successfully. Please sign in.");
      setRecoveryOpen(false);
      setRecStep(1);
      setPhone(recPhone.trim());
      setPin("");
      setRecCode("");
      setRecNewPin("");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setRecLoading(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-background lg:grid lg:grid-cols-12">
      {/* Left Brand / Product Context Panel (Desktop) */}
      <div className="hidden flex-col justify-between border-r border-border bg-surface p-10 lg:col-span-5 lg:flex xl:p-14">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="font-display text-lg font-bold tracking-tight text-foreground">
              Warden PG
            </span>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Accommodation &amp; Rent OS
            </p>
          </div>
        </div>

        <div className="max-w-md space-y-6">
          <Badge variant="secondary" className="h-6 px-2.5 text-xs">
            India-first PG Operations
          </Badge>
          <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-foreground">
            Transparent rent, occupancy, and daily operations in one place.
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Built for property owners, wardens, and residents — with verified UPI payment tracking, immutable financial ledgers, and instant room &amp; helpdesk workflows.
          </p>

          <div className="space-y-3 pt-2">
            {[
              {
                icon: Wallet,
                title: "Verified UPI & Cash Ledger",
                desc: "Owner QR, Warden QR, and cash settlements tracked with zero ambiguity.",
              },
              {
                icon: CheckCircle2,
                title: "Role-Specific Workspaces",
                desc: "Dedicated app-style portals for Tenants, Wardens, and Owners.",
              },
              {
                icon: ShieldCheck,
                title: "Secure & Audit-Ready",
                desc: "PIN-protected sessions, encrypted backups, and immutable audit logs.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{item.title}</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Installable PWA · Works seamlessly on mobile &amp; desktop
        </p>
      </div>

      {/* Mobile App Hero + Sheet-Style Login / Desktop Sign-In Column */}
      <div className="flex min-h-dvh flex-col bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 lg:col-span-7 lg:items-center lg:justify-center lg:bg-none lg:px-6 lg:py-8">
        {/* Mobile Brand Hero Strip */}
        <div className="flex flex-col items-start px-5 pb-8 pt-[calc(2.5rem+env(safe-area-inset-top))] text-white transition-all [[data-keyboard-open=true]_&]:pb-3 [[data-keyboard-open=true]_&]:pt-[calc(0.75rem+env(safe-area-inset-top))] lg:hidden">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20 backdrop-blur-sm [[data-keyboard-open=true]_&]:hidden">
            <Building2 className="h-6 w-6 text-white" aria-hidden="true" />
          </div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-indigo-200">
            Warden PG
          </span>
          <h1 className="mt-1 font-display text-2xl font-bold leading-tight tracking-tight [[data-keyboard-open=true]_&]:text-lg">
            Smart living, made effortless.
          </h1>
          <p className="mt-1 text-xs text-indigo-200/90 [[data-keyboard-open=true]_&]:hidden">
            Rent, Wi-Fi, receipts &amp; support for residents and staff.
          </p>
        </div>

        {/* White rounded-t-3xl sheet on mobile, crisp elevated card on desktop */}
        <div className="flex flex-1 flex-col rounded-t-[2rem] bg-surface px-5 pb-[calc(1.75rem+env(safe-area-inset-bottom))] pt-7 shadow-[0_-12px_40px_rgba(15,23,42,0.2)] [[data-keyboard-open=true]_&]:pb-[calc(1.5rem+var(--kb-height,0px))] [[data-keyboard-open=true]_&]:pt-5 lg:w-full lg:max-w-md lg:flex-initial lg:rounded-3xl lg:border lg:border-border lg:p-8 lg:shadow-elevated">
          <div className="mb-5 hidden lg:block">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Welcome back
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Sign in with your 10-digit mobile number and 4-digit PIN
            </p>
          </div>

          <div className="mb-5 lg:hidden">
            <h2 className="font-display text-lg font-bold text-foreground">
              Sign in to continue
            </h2>
            <p className="text-xs text-muted-foreground">
              Enter your registered mobile number &amp; 4-digit PIN
            </p>
          </div>

          <form onSubmit={handleLogin} className="flex flex-1 flex-col space-y-5">
            <InputField
              id="login-phone"
              name="phone"
              label="Mobile Number (+91)"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              clearable
              placeholder="10-digit mobile number"
              value={phone}
              error={fieldErrors.phone}
              onValueChange={(v, details) => {
                const clean = String(v).replace(/\D/g, "").slice(0, 10);
                if (clean === phone && clean !== String(v)) {
                  details?.cancel?.();
                  return;
                }
                setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                setPhone(clean);
              }}
              required
              autoComplete="tel"
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="login-pin" className="text-sm font-semibold text-foreground">
                  4-Digit PIN
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setRecPhone(phone);
                    setRecStep(1);
                    setRecoveryOpen(true);
                  }}
                  className="tap-press rounded-full px-2 py-1 text-xs font-bold text-primary hover:bg-primary-soft"
                >
                  Forgot PIN?
                </button>
              </div>
              <PinBoxInput
                id="login-pin"
                name="pin"
                value={pin}
                masked
                error={fieldErrors.pin}
                onValueChange={(val) => {
                  setFieldErrors((prev) => ({ ...prev, pin: undefined }));
                  setPin(val);
                }}
                required
              />
            </div>

            {errorMsg && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{errorMsg}</AlertDescription>
              </Alert>
            )}

            <div className="mt-auto space-y-3 pt-2 lg:mt-0">
              <Button
                type="submit"
                loading={loading}
                className="h-12 w-full rounded-2xl text-sm font-bold shadow-sm"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                Sign In Securely
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                Stays signed in for 30 days on this device · Need help? Ask your PG Warden.
              </p>
            </div>
          </form>
        </div>
      </div>

      <BottomSheet
        open={recoveryOpen}
        onClose={() => setRecoveryOpen(false)}
        title="PIN Recovery"
        subtitle={`Step ${recStep} of 2 · Reset via registered email`}
      >
        {/* Subtle Step Progress Indicator */}
        <div className="mb-4 flex gap-1.5">
          <span className="h-1 flex-1 rounded-full bg-primary" />
          <span className={`h-1 flex-1 rounded-full ${recStep === 2 ? "bg-primary" : "bg-muted"}`} />
        </div>

        {recStep === 1 ? (
          <form onSubmit={handleRequestCode} className="space-y-4">
            <InputField
              id="rec-phone"
              name="recPhone"
              label="Registered Mobile Number"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              clearable
              placeholder="10-digit mobile"
              autoComplete="tel"
              value={recPhone}
              error={recErrors.phone}
              onValueChange={(v, details) => {
                const clean = String(v).replace(/\D/g, "").slice(0, 10);
                if (clean === recPhone && clean !== String(v)) {
                  details?.cancel?.();
                  return;
                }
                setRecErrors((prev) => ({ ...prev, phone: undefined }));
                setRecPhone(clean);
              }}
              required
            />
            <SheetFooterBar>
              <Button type="submit" loading={recLoading} className="w-full">
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                Send 6-Digit Email Code
              </Button>
            </SheetFooterBar>
          </form>
        ) : (
          <form onSubmit={handleConfirmRecovery} className="space-y-4">
            <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              Verification code requested for{" "}
              <strong className="tabular-nums text-foreground">{maskPhone(recPhone)}</strong>
            </p>
            <OtpField
              id="rec-code"
              name="code"
              label="6-Digit Recovery Code"
              length={6}
              value={recCode}
              error={recErrors.code}
              onValueChange={(v, details) => {
                const clean = String(v).replace(/\D/g, "").slice(0, 6);
                if (clean === recCode && clean !== String(v)) {
                  details?.cancel?.();
                  return;
                }
                setRecErrors((prev) => ({ ...prev, code: undefined }));
                setRecCode(clean);
              }}
              helper="Enter or paste the code sent to your email"
              required
            />
            <PinBoxInput
              id="rec-new-pin"
              name="newPin"
              label="New 4-Digit PIN"
              value={recNewPin}
              masked
              error={recErrors.newPin}
              onValueChange={(val) => {
                setRecErrors((prev) => ({ ...prev, newPin: undefined }));
                setRecNewPin(val);
              }}
              required
            />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">Didn&apos;t receive it?</span>
              <button
                type="button"
                disabled={resendCooldown > 0 || recLoading}
                onClick={() => requestCodeForPhone(recPhone)}
                className="min-h-[36px] rounded-lg px-2 font-semibold text-primary hover:bg-primary-soft disabled:opacity-50"
              >
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend Code"}
              </button>
            </div>
            <SheetFooterBar>
              <Button variant="secondary" onClick={() => setRecStep(1)}>
                Back
              </Button>
              <Button type="submit" loading={recLoading} className="flex-1">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Reset PIN
              </Button>
            </SheetFooterBar>
          </form>
        )}
      </BottomSheet>
    </div>
  );
}
