"use client";

import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@/components/keyframery/accordion";
import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@/components/keyframery/meter";
import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "@/components/keyframery/pagination";
import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from "@/components/keyframery/progress";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
} from "@/components/keyframery/timeline";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/keyframery/tooltip";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";

export function AppSegmentedControl({
  value,
  onValueChange,
  options = [],
  ariaLabel,
  className = "",
}) {
  const isFullWidth = /\bw-full\b/.test(className);
  return (
    <div
      className={cn(
        "no-scrollbar min-w-0 max-w-full",
        isFullWidth ? "w-full" : "overflow-x-auto pb-0.5 scroll-px-1"
      )}
    >
      <SegmentedControl
        aria-label={ariaLabel}
        value={value}
        onValueChange={onValueChange}
        className={cn(
          "relative items-center gap-1 rounded-xl border border-border/70 bg-muted/80 p-1 shadow-[inset_0_1px_2px_rgba(15,23,42,0.05)] outline-none data-disabled:opacity-60",
          isFullWidth ? "flex w-full" : "inline-flex w-max min-w-0 flex-nowrap",
          className
        )}
      >
        {options.map((opt) => (
          <SegmentedControlItem
            key={opt.value}
            value={opt.value}
            className={cn(
              "inline-flex min-h-[40px] flex-1 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium text-muted-foreground outline-none select-none transition-[background-color,color,box-shadow] duration-150 sm:min-h-[36px] sm:px-3",
              "hover:text-foreground",
              "aria-checked:bg-surface aria-checked:font-semibold aria-checked:text-foreground aria-checked:shadow-sm aria-checked:ring-1 aria-checked:ring-border/70",
              "data-[checked]:bg-surface data-[checked]:font-semibold data-[checked]:text-foreground data-[checked]:shadow-sm data-[checked]:ring-1 data-[checked]:ring-border/70",
              "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-muted",
              "data-disabled:pointer-events-none data-disabled:opacity-40"
            )}
          >
            {opt.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

export function AppTabs({ value, defaultValue, onValueChange, tabs = [], className = "" }) {
  return (
    <Tabs
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      className={cn("flex min-w-0 flex-col", className)}
    >
      <div className="no-scrollbar w-full min-w-0 max-w-full overflow-x-auto pb-0.5 scroll-px-1">
        <TabsList className="inline-flex min-w-full w-max items-center gap-1 rounded-2xl border border-border/70 bg-muted/80 p-1 shadow-[inset_0_1px_2px_rgba(15,23,42,0.05)] sm:min-w-0 sm:w-fit">
          {tabs.map((t) => (
            <TabsTab
              key={t.value}
              value={t.value}
              className={cn(
                "inline-flex min-h-[42px] flex-1 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-medium text-muted-foreground outline-none select-none transition-[background-color,color,box-shadow] duration-150 sm:min-h-[38px] sm:flex-initial sm:px-4 sm:text-[13px]",
                "hover:text-foreground",
                "aria-selected:bg-surface aria-selected:font-semibold aria-selected:text-foreground aria-selected:shadow-sm aria-selected:ring-1 aria-selected:ring-border/70",
                "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-muted",
                "data-disabled:pointer-events-none data-disabled:opacity-40"
              )}
            >
              {t.label}
            </TabsTab>
          ))}
        </TabsList>
      </div>
      <div className="mt-3 min-w-0 flex-1">
        {tabs.map((t) => (
          <TabsPanel
            key={t.value}
            value={t.value}
            className="min-w-0 pt-1 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t.content}
          </TabsPanel>
        ))}
      </div>
    </Tabs>
  );
}

export function AppAccordion({ items = [], multiple = false, defaultValue, className = "" }) {
  return (
    <Accordion
      multiple={multiple}
      defaultValue={defaultValue}
      className={cn("w-full max-w-none rounded-2xl border border-border bg-card px-4", className)}
    >
      {items.map((item) => (
        <AccordionItem key={item.value} value={item.value}>
          <AccordionHeader>
            <AccordionTrigger className="min-h-[48px] text-sm font-semibold">
              {item.title}
            </AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel className="text-xs leading-relaxed text-muted-foreground">
            {item.content}
          </AccordionPanel>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

export function AppPagination({ page, pageCount, onPageChange, ariaLabel = "Pagination", className = "" }) {
  if (!pageCount || pageCount <= 1) return null;
  return (
    <Pagination
      aria-label={ariaLabel}
      page={page}
      pageCount={pageCount}
      onPageChange={onPageChange}
      className={cn("flex justify-center pt-2", className)}
    >
      <PaginationList>
        {({ items }) => (
          <>
            <PaginationItem>
              <PaginationPrevious aria-label="Previous page" />
            </PaginationItem>
            {items.map((item, idx) => (
              <PaginationItem key={typeof item === "number" ? item : `el-${idx}`}>
                {typeof item === "number" ? (
                  <PaginationLink page={item} />
                ) : (
                  <PaginationEllipsis />
                )}
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext aria-label="Next page" />
            </PaginationItem>
          </>
        )}
      </PaginationList>
    </Pagination>
  );
}

export function AppMeter({ label, value = 0, max = 100, valueText, className = "" }) {
  const safeMax = Math.max(1, max);
  const pct = Math.min(100, Math.max(0, Math.round((value / safeMax) * 100)));
  return (
    <Meter value={value} min={0} max={safeMax} className={cn("w-full min-w-0 max-w-full space-y-1.5", className)}>
      <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
        <MeterLabel className="truncate font-semibold text-foreground">{label}</MeterLabel>
        <MeterValue className="tabular-nums shrink-0 font-bold text-foreground">
          {valueText || `${pct}%`}
        </MeterValue>
      </div>
      <MeterTrack>
        <MeterIndicator />
      </MeterTrack>
    </Meter>
  );
}

export function AppProgress({ label, value = 0, max = 100, className = "" }) {
  const pct = Math.min(100, Math.max(0, Math.round((value / Math.max(1, max)) * 100)));
  return (
    <Progress value={value} max={max} className={cn("w-full min-w-0 max-w-full space-y-1.5", className)}>
      {label && (
        <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
          <ProgressLabel className="truncate font-semibold text-foreground">{label}</ProgressLabel>
          <ProgressValue className="tabular-nums shrink-0 text-muted-foreground">{pct}%</ProgressValue>
        </div>
      )}
      <ProgressTrack>
        <ProgressIndicator />
      </ProgressTrack>
    </Progress>
  );
}

export function AppAvatar({ name = "User", src = "", sizeClass = "h-10 w-10", className = "" }) {
  const initials = String(name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
  return (
    <Avatar
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary-soft text-xs font-bold text-primary ring-1 ring-black/5",
        sizeClass,
        className
      )}
    >
      {src ? <AvatarImage src={src} alt={name} className="h-full w-full object-cover" /> : null}
      <AvatarFallback>{initials || "U"}</AvatarFallback>
    </Avatar>
  );
}

export function AppTooltip({ label, children }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent sideOffset={6}>{label}</TooltipContent>
    </Tooltip>
  );
}

export function AppTimeline({ items = [], ariaLabel = "Timeline", className = "" }) {
  if (!items.length) return null;
  return (
    <Timeline aria-label={ariaLabel} className={className}>
      {items.map((item, idx) => (
        <TimelineItem key={item.id || idx}>
          <TimelineMarker
            className={
              item.tone === "success"
                ? "bg-success text-white"
                : item.tone === "danger"
                  ? "bg-danger text-white"
                  : item.tone === "warning"
                    ? "bg-warning text-white"
                    : "bg-primary text-white"
            }
          />
          {idx < items.length - 1 && <TimelineConnector />}
          <TimelineTitle>{item.title}</TimelineTitle>
          {item.time && <TimelineTime dateTime={item.dateTime}>{item.time}</TimelineTime>}
          {(item.description || item.trailing) && (
            <TimelineDescription>
              {item.description}
              {item.trailing && (
                <div className={item.description ? "mt-1" : ""}>{item.trailing}</div>
              )}
            </TimelineDescription>
          )}
        </TimelineItem>
      ))}
    </Timeline>
  );
}
