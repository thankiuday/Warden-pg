"use client";

import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Eye,
  EyeOff,
  MessageCircle,
  Phone,
  Wifi,
} from "lucide-react";
import { AppAvatar, StatusPill } from "@/components/ui/Primitives.jsx";
import { cn } from "@/lib/utils";
import { CopyChipButton } from "./Controls.jsx";

/**
 * PhonePe / CRED / Splitwise passbook ledger row.
 * Directional icon + crisp title/meta + bold tabular right-aligned amount.
 */
export function PassbookRow({
  direction = "in",
  icon: CustomIcon,
  title,
  subtitle,
  amountText,
  status,
  statusLabel,
  onClick,
  className = "",
}) {
  const isCredit = direction === "in";
  const Icon = CustomIcon || (isCredit ? ArrowDownLeft : ArrowUpRight);

  const inner = (
    <>
      <div
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
          isCredit
            ? "bg-success-soft text-success"
            : "bg-slate-100 text-slate-700"
        )}
      >
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-sm font-semibold text-foreground">
          {title}
        </p>
        {subtitle && (
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
        <span
          className={cn(
            "tabular-nums font-display text-sm font-bold",
            isCredit ? "text-success" : "text-foreground"
          )}
        >
          {amountText}
        </span>
        {status && (
          <StatusPill status={status} label={statusLabel} className="h-5 px-2 text-[10px]" />
        )}
      </div>
    </>
  );

  const cls = cn(
    "flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors sm:px-4",
    onClick && "cursor-pointer hover:bg-muted/50 active:bg-muted/80",
    className
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {inner}
      </button>
    );
  }
  return <div className={cls}>{inner}</div>;
}

/**
 * Airbnb Check-In Guide style Wi-Fi credential card (reused in Tenant Contacts).
 */
export function WifiCredentialCard({ ssid, password, onCopied, compact = false, className = "" }) {
  const [visible, setVisible] = useState(false);

  if (!ssid && !password) return null;

  return (
    <div
      className={cn(
        "rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 text-white shadow-elevated",
        compact ? "p-3.5" : "p-4 sm:p-5",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/12 text-white">
            <Wifi className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">
              House Wi-Fi
            </p>
            <p className="truncate font-display text-sm font-bold text-white">
              {ssid || "Not configured"}
            </p>
          </div>
        </div>
        {ssid && (
          <CopyChipButton
            text={ssid}
            label="SSID"
            onCopied={() => onCopied?.("Wi-Fi name copied")}
            className="min-h-[34px] border-white/15 bg-white/10 px-2.5 text-[11px] text-white hover:bg-white/20"
          />
        )}
      </div>

      {password && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-white/10 px-3 py-2.5 ring-1 ring-white/10">
          <div className="min-w-0 flex-1">
            <span className="block text-[10px] font-medium text-indigo-200">Password</span>
            <span className="select-text block truncate font-mono text-sm font-bold tracking-wide text-white">
              {visible ? password : "•".repeat(Math.min(12, Math.max(6, password.length)))}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setVisible((v) => !v)}
              aria-label={visible ? "Hide password" : "Show password"}
              className="tap-press flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
            >
              {visible ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <CopyChipButton
              text={password}
              label="Copy"
              onCopied={() => onCopied?.("Wi-Fi password copied")}
              className="min-h-[36px] border-0 bg-white px-3 text-xs font-bold text-slate-900 hover:bg-indigo-50"
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Compact Avatar + Role/Hours + Call / WhatsApp icon-button row
 * (reused in Tenant Contacts & Warden Staff).
 */
export function StaffContactRow({
  name,
  role,
  dutyHours,
  phone,
  availability = "AVAILABLE",
  trailing,
  className = "",
}) {
  const isAvailable = String(availability).toUpperCase() === "AVAILABLE";
  const cleanPhone = String(phone || "").replace(/\D/g, "");
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  return (
    <div
      className={cn(
        "flex min-h-[64px] items-center gap-3 px-3.5 py-2.5 sm:px-4",
        className
      )}
    >
      <div className="relative shrink-0">
        <AppAvatar name={name || "S"} sizeClass="h-10 w-10" />
        <span
          title={isAvailable ? "Available" : "On Leave"}
          className={cn(
            "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-surface",
            isAvailable ? "bg-success" : "bg-danger"
          )}
        />
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-sm font-semibold text-foreground">
          {name}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {[role, dutyHours].filter(Boolean).join(" · ")}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {phone && (
          <a
            href={`tel:${phone}`}
            aria-label={`Call ${name}`}
            className="tap-press flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary transition hover:bg-primary/15"
          >
            <Phone className="h-4 w-4" aria-hidden="true" />
          </a>
        )}
        {waPhone && !trailing && (
          <a
            href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
              `Hi ${name}, reaching out from Warden PG.`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`WhatsApp ${name}`}
            className="tap-press flex h-10 w-10 items-center justify-center rounded-full bg-success-soft text-success transition hover:bg-success/15"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
          </a>
        )}
        {trailing}
      </div>
    </div>
  );
}
