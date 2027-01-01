"use client";
export * from "@/components/keyframery/primitives/progress";
import {
  Progress as ProgressRoot,
  ProgressIndicator as ProgressIndicatorPart,
  ProgressLabel as ProgressLabelPart,
  ProgressTrack as ProgressTrackPart,
  ProgressValue as ProgressValuePart
} from "@/components/keyframery/primitives/progress";
import { Speed } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function Progress({ speed, className, ...props }) {
  return <Speed speed={speed}>
      <ProgressRoot
    className={withClass("group/progress grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-[var(--progress-gap,0.5rem)]", className)}
    {...props}
  />
    </Speed>;
}
function ProgressLabel({ className, ...props }) {
  return <ProgressLabelPart
    className={withClass("truncate text-[13px] leading-5 font-medium text-[color:var(--progress-ink,var(--foreground))]", className)}
    {...props}
  />;
}
function ProgressValue({ className, ...props }) {
  return <ProgressValuePart
    className={withClass(
      cn(
        "col-start-2 text-[13px] leading-5 text-[color:var(--progress-value-ink,var(--muted-foreground))] tabular-nums",
        "transition-colors duration-[calc(150ms*var(--kf-speed,1))] data-complete:text-[color:var(--progress-ink,var(--foreground))] motion-reduce:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
function ProgressTrack({ className, ...props }) {
  return <ProgressTrackPart
    className={withClass(
      cn(
        "relative col-span-full h-[var(--progress-height,0.375rem)] w-full rounded-[var(--progress-radius,9999px)] bg-[var(--progress-track,var(--muted))]",
        "shadow-[inset_0_1px_2px_rgb(0_0_0/0.07),inset_0_0_0_1px_rgb(0_0_0/0.035)]",
        "dark:shadow-[inset_0_1px_2px_rgb(0_0_0/0.5),inset_0_0_0_1px_rgb(255_255_255/0.04)]"
      ),
      className
    )}
    {...props}
  />;
}
function ProgressIndicator({
  className,
  ...props
}) {
  return <ProgressIndicatorPart
    className={withClass(
      cn(
        "rounded-[var(--progress-radius,9999px)] bg-[var(--progress-fill,var(--primary))]",
        "shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]",
        "data-complete:bg-[var(--progress-complete,oklch(0.62_0.16_150))]",
        "motion-reduce:data-indeterminate:opacity-30"
      ),
      className
    )}
    {...props}
  />;
}
export {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue
};
