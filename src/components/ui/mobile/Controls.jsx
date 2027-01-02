"use client";

import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy } from "lucide-react";
import {
  OTPInput,
  OTPInputGroup,
  OTPInputSlot,
} from "@/components/keyframery/otp-input";
import { cn } from "@/lib/utils";

/**
 * Best-effort micro haptic tap on Android PWAs (no-op on unsupported browsers/iOS).
 */
export function triggerHaptic(pattern = 8) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore
  }
}

/**
 * Smooth horizontal snap-scroll chip rail for filters, categories, floors & quick jumps.
 * When `sticky` is true, docks seamlessly below AppShell's safe-area-aware header.
 */
export function HorizontalChipRail({
  options = [],
  value,
  onChange,
  ariaLabel = "Filter options",
  sticky = false,
  stickyTopClass = "top-[var(--app-header-h,3.5rem)]",
  bleed = true,
  className = "",
}) {
  return (
    <div
      className={cn(
        "min-w-0",
        sticky &&
          cn(
            "sticky z-10 -mx-3 border-b border-border/60 bg-background/95 px-3 py-2 backdrop-blur-md sm:-mx-6 sm:px-6",
            stickyTopClass
          ),
        !sticky && bleed && "-mx-3 px-3 sm:mx-0 sm:px-0",
        className
      )}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="no-scrollbar flex snap-x snap-mandatory items-center gap-2 overflow-x-auto scroll-px-3 py-0.5"
      >
        {options.map((opt) => {
          const active = value === opt.value;
          const Icon = opt.icon;
          const showCount = opt.count !== undefined && opt.count !== null;
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                triggerHaptic(6);
                onChange?.(opt.value);
              }}
              className={cn(
                "tap-press inline-flex min-h-[38px] shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-all select-none sm:min-h-[36px]",
                active
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-surface text-foreground/80 hover:bg-muted/70"
              )}
            >
              {Icon && (
                <Icon
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    active ? "text-primary-foreground" : opt.iconClass || "text-muted-foreground"
                  )}
                  aria-hidden="true"
                />
              )}
              <span>{opt.label}</span>
              {showCount && (
                <span
                  className={cn(
                    "tabular-nums inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none",
                    active
                      ? "bg-white/25 text-white"
                      : opt.count > 0 && opt.urgent
                        ? "bg-danger text-white"
                        : "bg-muted text-muted-foreground"
                  )}
                >
                  {opt.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function shiftMonthString(yyyyMm, delta) {
  const [yStr, mStr] = String(yyyyMm || "").split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return yyyyMm;
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthShort(yyyyMm) {
  const [yStr, mStr] = String(yyyyMm || "").split("-");
  const m = Number(mStr);
  if (!yStr || !m || m < 1 || m > 12) return yyyyMm || "";
  return `${MONTH_NAMES[m - 1]} ${yStr}`;
}

/**
 * Crisp native `< May 2026 >` stepper replacing inconsistent native `<input type="month">`.
 */
export function MonthStepper({ value, onChange, maxMonth, className = "" }) {
  const nextMonth = shiftMonthString(value, 1);
  const disableNext = Boolean(maxMonth && nextMonth > maxMonth);

  return (
    <div
      className={cn(
        "inline-flex items-center justify-between gap-1 rounded-full border border-border bg-surface p-1 shadow-card",
        className
      )}
    >
      <button
        type="button"
        aria-label="Previous month"
        onClick={() => {
          triggerHaptic(6);
          onChange?.(shiftMonthString(value, -1));
        }}
        className="tap-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground transition hover:bg-muted sm:h-8 sm:w-8"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="tabular-nums min-w-[92px] select-none px-1.5 text-center font-display text-xs font-bold text-foreground sm:text-sm">
        {formatMonthShort(value)}
      </span>
      <button
        type="button"
        aria-label="Next month"
        disabled={disableNext}
        onClick={() => {
          triggerHaptic(6);
          onChange?.(nextMonth);
        }}
        className="tap-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground transition hover:bg-muted disabled:opacity-35 sm:h-8 sm:w-8"
      >
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Reusable clipboard copy trigger with inline checkmark morph & haptic tap.
 */
export function CopyChipButton({
  text,
  label,
  copiedLabel = "Copied",
  onCopied,
  variant = "pill",
  ariaLabel,
  className = "",
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e) => {
    e?.stopPropagation?.();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
    } catch {
      // Fallback for older webviews
      try {
        const ta = document.createElement("textarea");
        ta.value = String(text);
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        return;
      }
    }
    triggerHaptic(10);
    setCopied(true);
    onCopied?.(text);
    setTimeout(() => setCopied(false), 1800);
  };

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={handleCopy}
        aria-label={ariaLabel || `Copy ${label || text}`}
        className={cn(
          "tap-press inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground transition hover:bg-muted sm:h-9 sm:w-9",
          copied && "border-success/40 bg-success-soft text-success",
          className
        )}
      >
        {copied ? (
          <Check className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={ariaLabel || `Copy ${label || text}`}
      className={cn(
        "tap-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-foreground transition hover:bg-muted select-none",
        copied && "border-success/40 bg-success-soft text-success",
        className
      )}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{label || text}</span>
        </>
      )}
    </button>
  );
}

/**
 * Tactile 4-digit segmented PIN input built on Keyframery OTPInput.
 */
export function PinBoxInput({
  id,
  name,
  value = "",
  onValueChange,
  label,
  error,
  helper,
  required,
  disabled,
  autoFocus = false,
  masked = false,
  placeholder = "•",
  className = "",
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <label htmlFor={id} className="block text-sm font-semibold text-foreground">
          {label}
        </label>
      )}
      <OTPInput
        id={id}
        name={name}
        maxLength={4}
        value={value}
        onValueChange={(next) => {
          const digits = String(next || "").replace(/\D/g, "").slice(0, 4);
          onValueChange?.(digits);
        }}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        inputMode="numeric"
        autoComplete="one-time-code"
        className="w-full justify-start"
      >
        <OTPInputGroup className="grid w-full grid-cols-4 gap-2.5 sm:gap-3">
          {[0, 1, 2, 3].map((idx) => {
            const ph = placeholder ? (placeholder[idx] ?? placeholder[0]) : "";
            return (
              <OTPInputSlot
                key={idx}
                index={idx}
                className={cn(
                  "tabular-nums h-14 w-full rounded-2xl border border-input bg-surface text-xl font-bold shadow-xs transition",
                  "focus:border-primary focus:ring-3 focus:ring-primary/20",
                  masked && value[idx] && "text-transparent [text-shadow:0_0_0_#0F172A]",
                  error && "border-danger/60 bg-danger-soft/30"
                )}
              >
                {(state) =>
                  state.char ? (
                    <span className="inline-block">{state.char}</span>
                  ) : !state.hasFakeCaret && ph ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none select-none text-base font-medium text-muted-foreground/45"
                    >
                      {ph}
                    </span>
                  ) : null
                }
              </OTPInputSlot>
            );
          })}
        </OTPInputGroup>
      </OTPInput>
      {helper && !error && (
        <p className="text-xs text-muted-foreground">{helper}</p>
      )}
      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
