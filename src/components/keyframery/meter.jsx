"use client";
export * from "@/components/keyframery/primitives/meter";
import {
  Meter as MeterRoot,
  MeterIndicator as MeterIndicatorPart,
  MeterLabel as MeterLabelPart,
  MeterTrack as MeterTrackPart,
  MeterValue as MeterValuePart
} from "@/components/keyframery/primitives/meter";
import { Speed } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function Meter({
  speed,
  className,
  high,
  ...props
}) {
  const over = high !== void 0 && props.value > high;
  return <Speed speed={speed}>
      <MeterRoot
    data-high={over ? "" : void 0}
    className={withClass("group/meter grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-[var(--meter-gap,0.5rem)]", className)}
    {...props}
  />
    </Speed>;
}
function MeterLabel({ className, ...props }) {
  return <MeterLabelPart
    className={withClass("truncate text-[13px] leading-5 font-medium text-[color:var(--meter-ink,var(--foreground))]", className)}
    {...props}
  />;
}
function MeterValue({ className, ...props }) {
  return <MeterValuePart
    className={withClass(
      cn(
        "col-start-2 text-[13px] leading-5 text-[color:var(--meter-value-ink,var(--muted-foreground))] tabular-nums",
        "transition-colors duration-[calc(150ms*var(--kf-speed,1))] group-data-high/meter:text-[color:var(--meter-danger,var(--destructive))] motion-reduce:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
function MeterTrack({ className, ...props }) {
  return <MeterTrackPart
    className={withClass(
      cn(
        "relative col-span-full h-[var(--meter-height,0.375rem)] w-full rounded-[var(--meter-radius,9999px)] bg-[var(--meter-track,var(--muted))]",
        "shadow-[inset_0_1px_2px_rgb(0_0_0/0.07),inset_0_0_0_1px_rgb(0_0_0/0.035)]",
        "dark:shadow-[inset_0_1px_2px_rgb(0_0_0/0.5),inset_0_0_0_1px_rgb(255_255_255/0.04)]"
      ),
      className
    )}
    {...props}
  />;
}
function MeterIndicator({ className, ...props }) {
  return <MeterIndicatorPart
    className={withClass(
      cn(
        "rounded-[var(--meter-radius,9999px)] bg-[var(--meter-fill,var(--primary))]",
        "shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]",
        "group-data-high/meter:bg-[var(--meter-danger,var(--destructive))]"
      ),
      className
    )}
    {...props}
  />;
}
export {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue
};
