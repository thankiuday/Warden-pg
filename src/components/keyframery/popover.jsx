"use client";
export * from "@/components/keyframery/primitives/popover";
import {
  Popover as PopoverRoot,
  PopoverArrow as PopoverArrowPart,
  PopoverClose as PopoverClosePart,
  PopoverContent as PopoverContentPart,
  PopoverDescription as PopoverDescriptionPart,
  PopoverShortcut as PopoverShortcutPart,
  PopoverTitle as PopoverTitlePart,
  PopoverTrigger as PopoverTriggerPart
} from "@/components/keyframery/primitives/popover";
import { Speed, useSpeedStyle } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
const keyBase = cn(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 leading-none font-medium whitespace-nowrap outline-none select-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
  /* The primitive presses the key; colour and shadow ride the same 200ms pop. */
  "transition-[color,background-color,box-shadow,opacity,scale] duration-[calc(200ms*var(--kf-speed,1))] ease-pop",
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  "data-disabled:cursor-not-allowed data-disabled:opacity-50 data-pending:cursor-progress data-pending:opacity-70",
  "motion-reduce:transition-none!"
);
const keySurface = cn(
  "bg-[var(--popover-key,var(--background))] text-foreground dark:bg-[var(--popover-key,var(--accent))]",
  "shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_1px_rgb(0_0_0/0.05),0_3px_6px_-2px_rgb(0_0_0/0.1)]",
  "dark:shadow-[0_0_0_1px_rgb(255_255_255/0.07),inset_0_1px_0_rgb(255_255_255/0.08),0_2px_6px_-1px_rgb(0_0_0/0.6)]",
  "not-data-disabled:hover:bg-[color-mix(in_oklab,var(--popover-key,var(--background)),var(--foreground)_3%)]",
  "dark:not-data-disabled:hover:bg-[color-mix(in_oklab,var(--popover-key,var(--accent)),var(--foreground)_7%)]",
  "not-data-disabled:hover:shadow-[0_0_0_1px_rgb(0_0_0/0.1),0_1px_1px_rgb(0_0_0/0.05),0_4px_8px_-2px_rgb(0_0_0/0.12)]",
  "dark:not-data-disabled:hover:shadow-[0_0_0_1px_rgb(255_255_255/0.12),inset_0_1px_0_rgb(255_255_255/0.1),0_2px_6px_-1px_rgb(0_0_0/0.6)]",
  "not-data-disabled:active:shadow-[0_0_0_1px_rgb(0_0_0/0.1),0_1px_1px_rgb(0_0_0/0.04),0_1px_2px_-1px_rgb(0_0_0/0.06)]",
  "dark:not-data-disabled:active:shadow-[0_0_0_1px_rgb(255_255_255/0.09),inset_0_1px_0_rgb(255_255_255/0.04),0_1px_2px_-1px_rgb(0_0_0/0.6)]"
);
const sheet = cn(
  "m-0 max-h-(--available-height) w-[var(--popover-width,18rem)] max-w-[calc(100vw-16px)] overflow-visible border-0 p-[var(--popover-padding,1rem)] outline-none",
  "rounded-[var(--popover-radius,14px)] bg-[var(--popover-surface,var(--popover))] text-[color:var(--popover-ink,var(--popover-foreground))]",
  "shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_6px_-2px_rgb(0_0_0/0.08),0_12px_32px_-8px_rgb(0_0_0/0.18)]",
  "dark:shadow-[0_0_0_1px_rgb(255_255_255/0.08),0_12px_32px_-8px_rgb(0_0_0/0.7)]",
  /* As a sheet (presentation="sheet", or "auto" on small touch screens): UI SDK stretches it across
     the bottom of the screen, so it drops its own width, squares its bottom edge, leaves room for the
     home indicator and shows a grip. */
  "data-[presentation=sheet]:m-0 data-[presentation=sheet]:w-auto! data-[presentation=sheet]:min-w-0! data-[presentation=sheet]:max-w-none! data-[presentation=sheet]:rounded-b-none",
  "data-[presentation=sheet]:pt-6 data-[presentation=sheet]:pb-[calc(0.75rem+env(safe-area-inset-bottom))]",
  "data-[presentation=sheet]:after:pointer-events-none data-[presentation=sheet]:after:absolute data-[presentation=sheet]:after:top-2 data-[presentation=sheet]:after:left-1/2 data-[presentation=sheet]:after:h-1 data-[presentation=sheet]:after:w-9 data-[presentation=sheet]:after:-translate-x-1/2 data-[presentation=sheet]:after:rounded-full data-[presentation=sheet]:after:bg-foreground/15 data-[presentation=sheet]:after:content-['']"
);
function Popover({ speed, presentation = "auto", ...props }) {
  return <Speed speed={speed}>
      <PopoverRoot presentation={presentation} {...props} />
    </Speed>;
}
function PopoverTrigger({
  className,
  ...props
}) {
  return <PopoverTriggerPart
    className={withClass(
      cn(
        "group/popover-trigger",
        !props.render && [
          keyBase,
          keySurface,
          "h-8 rounded-[9px] px-3 text-[13px] [&_svg]:size-4",
          "data-open:bg-[color-mix(in_oklab,var(--popover-key,var(--background)),var(--foreground)_3%)] dark:data-open:bg-[color-mix(in_oklab,var(--popover-key,var(--accent)),var(--foreground)_7%)]"
        ],
        props.render && "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "[&_[data-slot=popover-chevron]]:text-[color:var(--popover-muted,var(--muted-foreground))] [&_[data-slot=popover-chevron]]:transition-transform [&_[data-slot=popover-chevron]]:duration-[calc(280ms*var(--kf-speed,1))] [&_[data-slot=popover-chevron]]:ease-spring",
        "data-open:[&_[data-slot=popover-chevron]]:rotate-180 motion-reduce:[&_[data-slot=popover-chevron]]:transition-none"
      ),
      className
    )}
    {...props}
  />;
}
function PopoverContent({
  className,
  sideOffset = 8,
  style,
  ...props
}) {
  return <PopoverContentPart
    sideOffset={sideOffset}
    className={withClass(sheet, className)}
    {...props}
    style={useSpeedStyle(style)}
  />;
}
function PopoverArrow({
  className,
  ...props
}) {
  return <PopoverArrowPart
    className={withClass(
      cn(
        "pointer-events-none h-[7px] w-3.5 text-[color:var(--popover-surface,var(--popover))]",
        "data-[side=bottom]:bottom-full data-[side=top]:top-full",
        "data-[side=left]:left-full data-[side=left]:h-3.5 data-[side=left]:w-[7px] data-[side=right]:right-full data-[side=right]:h-3.5 data-[side=right]:w-[7px]",
        "[&>svg]:absolute [&>svg]:top-1/2 [&>svg]:left-1/2 [&>svg]:h-[7px] [&>svg]:w-3.5 [&>svg]:-translate-1/2",
        "data-[side=top]:[&>svg]:rotate-180 data-[side=left]:[&>svg]:rotate-90 data-[side=right]:[&>svg]:-rotate-90"
      ),
      className
    )}
    {...props}
  >
      <svg viewBox="0 0 14 7" aria-hidden className="overflow-visible">
        <path
    d="M0 7.5 L5.6 1.2 Q7 -0.3 8.4 1.2 L14 7.5"
    fill="currentColor"
    className="stroke-black/[0.06] dark:stroke-white/[0.08]"
    strokeWidth="1"
  />
      </svg>
    </PopoverArrowPart>;
}
function PopoverTitle({
  className,
  ...props
}) {
  return <PopoverTitlePart
    className={withClass("text-[14px] leading-5 font-semibold tracking-tight", className)}
    {...props}
  />;
}
function PopoverDescription({
  className,
  ...props
}) {
  return <PopoverDescriptionPart
    className={withClass("text-[12px] leading-4 text-[color:var(--popover-muted,var(--muted-foreground))]", className)}
    {...props}
  />;
}
function PopoverClose({
  className,
  variant = "default",
  ...props
}) {
  return <PopoverClosePart
    data-variant={variant}
    className={withClass(
      cn(
        !props.render && [
          keyBase,
          "h-8 rounded-[9px] px-3 text-[13px] [&_svg]:size-4",
          variant === "default" && keySurface,
          variant === "primary" && [
            "bg-[var(--popover-primary,var(--primary))] text-primary-foreground",
            "shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.25)]",
            "dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.7),0_1px_2px_rgb(0_0_0/0.5)]",
            "not-data-disabled:hover:bg-[color-mix(in_oklab,var(--popover-primary,var(--primary)),var(--background)_14%)]",
            "not-data-disabled:active:shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_0_1px_rgb(0_0_0/0.3)]"
          ]
        ],
        props.render && "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      ),
      className
    )}
    {...props}
  />;
}
function PopoverShortcut({
  className,
  ...props
}) {
  return <PopoverShortcutPart
    className={withClass("ms-1 text-[12px] leading-none tracking-[0.04em] text-[color:var(--popover-muted,var(--muted-foreground))] tabular-nums", className)}
    {...props}
  />;
}
import { createPopoverController } from "@/components/keyframery/primitives/popover";
export {
  Popover,
  PopoverArrow,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverShortcut,
  PopoverTitle,
  PopoverTrigger,
  createPopoverController
};
