"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/keyframery/alert";
import { Badge } from "@/components/keyframery/badge";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Phone,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { BrandLogo, BrandLogoMark } from "@/components/ui/BrandLogo.jsx";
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
import { cn } from "@/lib/utils";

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
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const [installPrompt, setInstallPrompt] = useState(null);
  const [isStandalone, setIsStandalone] = useState(false);

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recStep, setRecStep] = useState(1);
  const [recPhone, setRecPhone] = useState("");
  const [recCode, setRecCode] = useState("");
  const [recNewPin, setRecNewPin] = useState("");
  const [recLoading, setRecLoading] = useState(false);
  const [recErrors, setRecErrors] = useState({});
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const standalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator?.standalone === true;
    setIsStandalone(Boolean(standalone));

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const t = setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const handleInstallClick = async () => {
    triggerHaptic(8);
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === "accepted") {
        setInstallPrompt(null);
      }
      return;
    }
    showToast("Open browser menu and tap 'Add to Home Screen' to install Warden PG.", "info");
  };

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

  const isPhoneComplete = phone.length === 10;

  return (
    <div className="min-h-dvh w-full bg-background lg:grid lg:grid-cols-12">
      {/* Left Brand / Product Context Panel (Desktop) */}
      <div className="hidden flex-col justify-between border-r border-border bg-surface p-10 lg:col-span-5 lg:flex xl:p-14">
        <BrandLogo size="md" tone="dark" />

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
      <div className="relative flex min-h-dvh flex-col overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 lg:col-span-7 lg:items-center lg:justify-center lg:bg-none lg:px-6 lg:py-8">
        {/* Ambient Brand Glow & Subtle Architectural Grid (Mobile only) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-72 overflow-hidden lg:hidden"
        >
          <div className="absolute -right-12 -top-12 h-56 w-56 rounded-full bg-primary/30 blur-3xl" />
          <div className="absolute -left-16 top-12 h-44 w-44 rounded-full bg-indigo-400/15 blur-2xl" />
          <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        </div>

        {/* Mobile Brand Stage */}
        <div className="relative z-10 flex flex-col items-center px-6 pb-7 pt-[calc(1rem+env(safe-area-inset-top))] text-center text-white transition-all [[data-keyboard-open=true]_&]:items-start [[data-keyboard-open=true]_&]:pb-3 [[data-keyboard-open=true]_&]:pt-[calc(0.75rem+env(safe-area-inset-top))] [[data-keyboard-open=true]_&]:text-left lg:hidden">
          {/* Top-right PWA Install Pill */}
          {!isStandalone && (
            <div className="mb-2 flex w-full justify-end [[data-keyboard-open=true]_&]:hidden">
              <button
                type="button"
                onClick={handleInstallClick}
                className="tap-press inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-indigo-100 ring-1 ring-white/20 backdrop-blur-sm hover:bg-white/15"
              >
                <Download className="h-3 w-3 text-indigo-200" aria-hidden="true" />
                <span>PWA install</span>
              </button>
            </div>
          )}

          <BrandLogoMark
            variant="glass"
            className="mb-3.5 h-14 w-14 rounded-2xl bg-indigo-600/35 ring-indigo-400/45 shadow-[0_0_28px_rgba(99,102,241,0.45)] [[data-keyboard-open=true]_&]:hidden"
          />
          <span className="inline-flex items-center rounded-full bg-white/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-indigo-100 ring-1 ring-white/15 backdrop-blur-sm">
            Warden PG
          </span>
          <h1 className="mt-3 font-display text-[1.65rem] font-bold leading-tight tracking-tight [[data-keyboard-open=true]_&]:mt-1.5 [[data-keyboard-open=true]_&]:text-lg">
            Smart PG living, sorted.
          </h1>
          <p className="mt-1.5 max-w-[270px] text-xs leading-relaxed text-indigo-200/90 [[data-keyboard-open=true]_&]:hidden">
            Pay rent, view mess menus, and manage stays in seconds.
          </p>
        </div>

        {/* Elevated Bottom Sheet on Mobile / Crisp Card on Desktop */}
        <div className="relative z-10 flex flex-1 flex-col rounded-t-[2rem] bg-surface px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_40px_rgba(15,23,42,0.28)] [[data-keyboard-open=true]_&]:pb-[calc(1.25rem+var(--kb-height,0px))] [[data-keyboard-open=true]_&]:pt-3 lg:w-full lg:max-w-md lg:flex-initial lg:rounded-3xl lg:border lg:border-border lg:p-8 lg:shadow-elevated">
          {/* Native Sheet Grabber Pill (Mobile) */}
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border lg:hidden" aria-hidden="true" />

          {/* Desktop Header */}
          <div className="mb-6 hidden lg:block">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Welcome back
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Sign in with your 10-digit mobile number and 4-digit PIN
            </p>
          </div>

          {/* Mobile Sheet Header */}
          <div className="mb-5 lg:hidden">
            <h2 className="font-display text-xl font-bold tracking-tight text-foreground">
              Log in or continue
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Enter your registered mobile number &amp; 4-digit PIN
            </p>
          </div>

          <form onSubmit={handleLogin} className="flex flex-1 flex-col">
            <div className="space-y-5">
              {/* Mobile Number with Inline +91 Prefix Pill */}
              <div className="space-y-1.5">
                <label
                  htmlFor="login-phone"
                  className="block text-sm font-semibold text-foreground"
                >
                  Mobile Number
                </label>
                <div
                  className={cn(
                    "flex h-12 items-center rounded-2xl border bg-surface px-3.5 transition-all",
                    "focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15",
                    fieldErrors.phone
                      ? "border-danger/60 bg-danger-soft/20"
                      : "border-input"
                  )}
                >
                  <span className="inline-flex shrink-0 items-center gap-1.5 border-r border-border pr-3 text-sm font-bold text-foreground select-none">
                    <Phone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>+91</span>
                  </span>
                  <input
                    id="login-phone"
                    name="phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="98765 43210"
                    value={phone}
                    onChange={(e) => {
                      const clean = String(e.target.value).replace(/\D/g, "").slice(0, 10);
                      setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                      setPhone(clean);
                    }}
                    required
                    autoComplete="tel"
                    className="tabular-nums h-full w-full flex-1 bg-transparent pl-3 text-base font-semibold tracking-wide text-foreground placeholder:font-normal placeholder:text-muted-foreground/70 focus:outline-none sm:text-sm"
                  />
                  {phone.length > 0 && !isPhoneComplete && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhone("");
                        setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                      }}
                      aria-label="Clear mobile number"
                      className="tap-press ml-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {isPhoneComplete && (
                    <CheckCircle2
                      className="ml-1.5 h-4.5 w-4.5 shrink-0 text-success"
                      aria-label="10 digits entered"
                    />
                  )}
                </div>
                {fieldErrors.phone && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {fieldErrors.phone}
                  </p>
                )}
              </div>

              {/* 4-Digit PIN with Show/Hide & Forgot PIN */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="login-pin"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>4-Digit PIN</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setShowPin((v) => !v);
                      }}
                      aria-label={showPin ? "Hide PIN" : "Show PIN"}
                      className="tap-press inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      {showPin ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Hide PIN</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Show PIN</span>
                        </>
                      )}
                    </button>
                    <span className="text-border" aria-hidden="true">·</span>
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
                </div>
                <PinBoxInput
                  id="login-pin"
                  name="pin"
                  value={pin}
                  masked={!showPin}
                  placeholder="•"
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

              {/* Primary CTA anchored tightly to the form */}
              <div className="pt-1">
                <Button
                  type="submit"
                  loading={loading}
                  className="tap-press h-12 w-full rounded-2xl text-sm font-bold shadow-[0_6px_20px_-4px_rgba(79,70,229,0.45)]"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span>Continue Securely</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Grounded Trust & Support Footer */}
            <div className="mt-auto pt-6 lg:mt-6 lg:pt-5">
              <div className="flex items-center justify-center gap-1.5 border-t border-border/70 pt-4 text-[11px] font-medium text-muted-foreground">
                <Lock className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                <span>256-bit Secure · Trusted Session · Tenant, Warden &amp; Owner</span>
              </div>
              <p className="mt-1.5 text-center text-[11px] text-muted-foreground/90">
                First time here? Ask your PG Warden for your 4-digit PIN.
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
              placeholder="•"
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
