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
} from "@/components/keyframery/segmented-control";
import { Tabs, TabsList, TabsPanel, TabsPanels, TabsTab } from "@/components/keyframery/tabs";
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

export function AppSegmentedControl({ value, onValueChange, options = [], ariaLabel, className = "" }) {
  return (
    <SegmentedControl
      aria-label={ariaLabel}
      value={value}
      onValueChange={onValueChange}
      className={cn("inline-flex max-w-full flex-wrap sm:flex-nowrap", className)}
    >
      {options.map((opt) => (
        <SegmentedControlItem
          key={opt.value}
          value={opt.value}
          className="min-h-[44px] whitespace-nowrap px-3 text-xs sm:min-h-[38px]"
        >
          {opt.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

export function AppTabs({ value, defaultValue, onValueChange, tabs = [], className = "" }) {
  return (
    <Tabs value={value} defaultValue={defaultValue} onValueChange={onValueChange} className={cn("min-w-0", className)}>
      <TabsList className="no-scrollbar flex w-full max-w-full justify-start overflow-x-auto">
        {tabs.map((t) => (
          <TabsTab key={t.value} value={t.value} className="shrink-0 whitespace-nowrap">
            {t.label}
          </TabsTab>
        ))}
      </TabsList>
      <TabsPanels>
        {tabs.map((t) => (
          <TabsPanel key={t.value} value={t.value} className="min-w-0 pt-2">
            {t.content}
          </TabsPanel>
        ))}
      </TabsPanels>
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
