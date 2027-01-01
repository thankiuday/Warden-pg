"use client";

import {
  Tooltip,
  TooltipArrow,
  TooltipContent,
  TooltipTrigger,
} from "@/components/keyframery/tooltip";
import { cn } from "@/lib/utils";
import { HelpCircle } from "lucide-react";

/**
 * Hover tooltip for admin report figures.
 * Always shows a pointer cursor and explains in plain language:
 *   - shows: what the number counts / how it is calculated
 *   - means: what it means for the business / what to do
 */
export function ReportTip({
  title,
  shows,
  means,
  className = "",
  showIcon = false,
  iconClassName = "",
  side = "top",
  children,
}) {
  if (!shows && !means) return children;

  return (
    <Tooltip delay={120}>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className={cn(
              "cursor-pointer outline-none focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-primary/50",
              showIcon && "inline-flex items-center gap-1",
              className
            )}
          />
        }
      >
        {children}
        {showIcon ? (
          <HelpCircle
            className={cn("h-3 w-3 shrink-0 opacity-60", iconClassName)}
            aria-hidden="true"
          />
        ) : null}
      </TooltipTrigger>
      <TooltipContent
        side={side}
        sideOffset={8}
        className="z-[120] block max-w-[270px] rounded-xl border border-slate-700/60 bg-slate-900 px-3 py-2.5 text-left text-xs leading-snug text-slate-100 shadow-xl [--tooltip-width:17rem]"
      >
        <div className="space-y-1">
          {title ? (
            <p className="text-[11px] font-bold tracking-wide text-white">{title}</p>
          ) : null}
          {shows ? (
            <p className="text-[11px] font-normal text-slate-200">
              <span className="font-semibold text-indigo-300">Shows: </span>
              {shows}
            </p>
          ) : null}
          {means ? (
            <p className="text-[11px] font-normal text-slate-300">
              <span className="font-semibold text-emerald-300">Means: </span>
              {means}
            </p>
          ) : null}
        </div>
        <TooltipArrow className="text-slate-900" />
      </TooltipContent>
    </Tooltip>
  );
}
