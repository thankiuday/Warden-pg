"use client";

import { cn } from "@/lib/utils";

/**
 * Responsive page heading.
 * On mobile (< lg), AppShell's sticky top bar already shows the route title & back arrow,
 * so `showOnMobile` defaults to false to prevent duplicate headers and reclaim ~80-120px
 * above the fold. Actions remain visible unless `hideActionsOnMobile` is set.
 */
export function PageHeader({
  title,
  description,
  actions,
  badge,
  showOnMobile = false,
  hideActionsOnMobile = false,
  className = "",
}) {
  if (!showOnMobile && (!actions || hideActionsOnMobile)) {
    return (
      <div
        className={cn(
          "hidden items-center justify-between gap-3 lg:flex",
          className
        )}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
              {title}
            </h1>
            {badge}
          </div>
          {description && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3",
        className
      )}
    >
      <div
        className={cn(
          "min-w-0 space-y-0.5 sm:space-y-1",
          !showOnMobile && "hidden lg:block"
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-lg font-bold tracking-tight text-foreground sm:text-2xl">
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div
          className={cn(
            "flex shrink-0 flex-wrap items-center gap-2",
            hideActionsOnMobile && "hidden lg:flex"
          )}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
