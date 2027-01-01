"use client";

import Link from "next/link";
import { ChevronRight, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Inset grouped list container matching iOS / Swiggy / Zomato account & ledger patterns.
 * Eliminates nested box-in-box cards while keeping crisp 1px surface contrast.
 */
export function GroupedList({ children, className = "" }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-card divide-y divide-border/70",
        className
      )}
    >
      {children}
    </div>
  );
}

export function GroupedListSection({ title, action, children, className = "" }) {
  return (
    <section className={cn("space-y-2", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 px-1">
          {title ? (
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {title}
            </h3>
          ) : (
            <span />
          )}
          {action}
        </div>
      )}
      <GroupedList>{children}</GroupedList>
    </section>
  );
}

/**
 * Single tappable row inside a GroupedList.
 * Supports `href` (Next Link), `onClick` (button), or static display mode.
 */
export function GroupedListRow({
  href,
  onClick,
  icon: Icon,
  iconTint = "bg-primary-soft text-primary",
  leading,
  title,
  subtitle,
  badge,
  trailing,
  showChevron,
  accentClass = "",
  disabled = false,
  className = "",
}) {
  const interactive = Boolean(href || onClick) && !disabled;
  const displayChevron = showChevron ?? interactive;

  const inner = (
    <>
      {leading ? (
        <div className="shrink-0">{leading}</div>
      ) : Icon ? (
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
            iconTint
          )}
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </div>
      ) : null}

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-display text-sm font-semibold text-foreground">
            {title}
          </span>
          {badge}
        </div>
        {subtitle && (
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>
        )}
      </div>

      {trailing && <div className="shrink-0">{trailing}</div>}
      {displayChevron && (
        <ChevronRight
          className="h-4 w-4 shrink-0 text-muted-foreground/60"
          aria-hidden="true"
        />
      )}
    </>
  );

  const rowClasses = cn(
    "flex min-h-[58px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors sm:px-4 sm:py-3",
    interactive && "cursor-pointer hover:bg-muted/50 active:bg-muted/80",
    disabled && "opacity-60",
    accentClass,
    className
  );

  if (href && !disabled) {
    return (
      <Link href={href} className={rowClasses}>
        {inner}
      </Link>
    );
  }
  if (onClick && !disabled) {
    return (
      <button type="button" onClick={onClick} className={rowClasses}>
        {inner}
      </button>
    );
  }
  return <div className={rowClasses}>{inner}</div>;
}

/**
 * Calm 1-line empty status banner so dashboards don't waste a full viewport on dashed boxes.
 */
export function CompactEmptyRow({
  icon: Icon = CheckCircle2,
  title = "All clear",
  subtitle,
  action,
  tone = "neutral",
  className = "",
}) {
  const toneCls =
    tone === "success"
      ? "bg-success-soft/60 text-success"
      : tone === "warning"
        ? "bg-warning-soft/70 text-warning"
        : "bg-muted text-muted-foreground";

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface px-3.5 py-3 shadow-card",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
            toneCls
          )}
        >
          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-semibold text-foreground">
            {title}
          </p>
          {subtitle && (
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
