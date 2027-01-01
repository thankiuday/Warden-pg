"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  AlertDescription,
} from "@/components/keyframery/alert";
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
  Card,
  InputField,
  OtpField,
  PasswordField,
} from "@/components/ui/Primitives.jsx";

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
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        body: check.data,
      });
      showToast(`Welcome back, ${data.user.name}`);
      router.replace(ROLE_HOME[data.user.role] || "/tenant");
    } catch (err) {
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
    <div className="min-h-screen w-full bg-background lg:grid lg:grid-cols-12">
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
                desc: "Dedicated mobile-first portals for Tenants, Wardens, and Owners.",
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

      {/* Right Sign-In Column */}
      <div className="flex min-h-screen flex-col items-center justify-center px-4 py-8 sm:px-6 lg:col-span-7">
        <div className="w-full min-w-0 max-w-md">
          <div className="mb-6 flex flex-col items-center text-center lg:items-start lg:text-left">
            <div className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-hover text-primary-foreground shadow-elevated lg:hidden">
              <Building2 className="h-7 w-7" aria-hidden="true" />
            </div>
            <Badge variant="secondary" className="mb-2.5 lg:hidden">
              Warden PG · Resident &amp; Staff App
            </Badge>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Welcome back
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Sign in with your 10-digit mobile number and 4-digit PIN
            </p>
          </div>

          <Card className="rounded-3xl p-6 shadow-elevated sm:p-7">
            <form onSubmit={handleLogin} className="space-y-4">
              <InputField
                id="login-phone"
                name="phone"
                label="Mobile Number"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                clearable
                placeholder="10-digit Indian mobile"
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

              <PasswordField
                id="login-pin"
                name="pin"
                label="4-Digit PIN"
                inputMode="numeric"
                maxLength={4}
                placeholder="••••"
                value={pin}
                error={fieldErrors.pin}
                onValueChange={(v, details) => {
                  const clean = String(v).replace(/\D/g, "").slice(0, 4);
                  if (clean === pin && clean !== String(v)) {
                    details?.cancel?.();
                    return;
                  }
                  setFieldErrors((prev) => ({ ...prev, pin: undefined }));
                  setPin(clean);
                }}
                required
                autoComplete="current-password"
                enterKeyHint="go"
                pattern="[0-9]*"
              />

              {errorMsg && (
                <Alert variant="destructive" role="alert">
                  <AlertDescription>{errorMsg}</AlertDescription>
                </Alert>
              )}

              <Button type="submit" loading={loading} className="h-12 w-full rounded-2xl text-sm font-bold shadow-sm">
                <Lock className="h-4 w-4" aria-hidden="true" />
                Sign In Securely
              </Button>

              <p className="text-center text-xs text-muted-foreground">
                You&apos;ll stay signed in for 30 days on this device.
              </p>
            </form>

            <div className="mt-4 border-t border-border pt-3 text-center">
              <button
                type="button"
                onClick={() => {
                  setRecPhone(phone);
                  setRecStep(1);
                  setRecoveryOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl px-3 text-xs font-semibold text-primary transition hover:bg-primary-soft"
              >
                Forgot your 4-digit PIN? Recover via Email
              </button>
            </div>
          </Card>

          <p className="mt-5 text-center text-xs text-muted-foreground">
            Need help? Contact your PG Owner or Warden for an in-person PIN reset.
          </p>
        </div>
      </div>

      <BottomSheet
        open={recoveryOpen}
        onClose={() => setRecoveryOpen(false)}
        title="PIN Recovery"
        subtitle="Reset your 4-digit PIN using a 6-digit email verification code"
      >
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
            <Button type="submit" loading={recLoading} className="w-full">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              Send 6-Digit Email Code
            </Button>
          </form>
        ) : (
          <form onSubmit={handleConfirmRecovery} className="space-y-4">
            <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              Verification code requested for mobile{" "}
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
              helper="Enter or paste the 6-digit code sent to your registered email"
              required
            />
            <PasswordField
              id="rec-new-pin"
              name="newPin"
              label="New 4-Digit PIN"
              inputMode="numeric"
              maxLength={4}
              placeholder="••••"
              value={recNewPin}
              error={recErrors.newPin}
              onValueChange={(v, details) => {
                const clean = String(v).replace(/\D/g, "").slice(0, 4);
                if (clean === recNewPin && clean !== String(v)) {
                  details?.cancel?.();
                  return;
                }
                setRecErrors((prev) => ({ ...prev, newPin: undefined }));
                setRecNewPin(clean);
              }}
              required
              autoComplete="new-password"
              pattern="[0-9]*"
            />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">Didn&apos;t receive the code?</span>
              <button
                type="button"
                disabled={resendCooldown > 0 || recLoading}
                onClick={() => requestCodeForPhone(recPhone)}
                className="min-h-[36px] rounded-lg px-2 font-semibold text-primary transition hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-50"
              >
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend Code"}
              </button>
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => setRecStep(1)}
              >
                Back
              </Button>
              <Button type="submit" loading={recLoading} className="flex-1">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Reset PIN
              </Button>
            </div>
          </form>
        )}
      </BottomSheet>
    </div>
  );
}
