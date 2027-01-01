"use client";
import {
  SegmentedControl as SegmentedControlRoot,
  SegmentedControlIndicator as SegmentedControlIndicatorPart,
  SegmentedControlItem as SegmentedControlItemPart
} from "@ui-sdk/react/segmented-control";
import * as React from "react";
import { cn } from "@/lib/utils";
export * from "@ui-sdk/react/segmented-control";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function SegmentedControl({ className, ...props }) {
  return <SegmentedControlRoot className={withClass("relative isolate", className)} {...props} />;
}
function SegmentedControlItem({ className, ...props }) {
  return <SegmentedControlItemPart
    className={withClass(
      "transition-[scale] duration-[calc(200ms*var(--kf-speed,1))] ease-pop not-data-disabled:not-data-readonly:active:scale-[calc(1-0.04*var(--kf-flourish,1))] motion-reduce:transition-none!",
      className
    )}
    {...props}
  />;
}
const stretchProperties = ["la", "lb", "ra", "rb", "ta", "tb", "ba", "bb"].map((n) => `@property --kf-${n}{syntax:"<length>";inherits:true;initial-value:0px}`).join("");
function SegmentedControlIndicator({
  className,
  ...props
}) {
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setReady(true), 150);
    return () => clearTimeout(timer);
  }, []);
  return <>
      <style href="kf-stretch" precedence="default">
        {stretchProperties}
      </style>
      <SegmentedControlIndicatorPart
    data-ready={ready || void 0}
    className={withClass(
      cn(
        "pointer-events-none absolute",
        /* No box while nothing is checked. */
        "[[data-slot=segmented-control]:not(:has([data-checked]))>&]:invisible",
        "[--kf-la:var(--segmented-control-indicator-left,0px)] [--kf-lb:var(--segmented-control-indicator-left,0px)]",
        "[--kf-ra:var(--segmented-control-indicator-right,0px)] [--kf-rb:var(--segmented-control-indicator-right,0px)]",
        "[--kf-ta:var(--segmented-control-indicator-top,0px)] [--kf-tb:var(--segmented-control-indicator-top,0px)]",
        "[--kf-ba:var(--segmented-control-indicator-bottom,0px)] [--kf-bb:var(--segmented-control-indicator-bottom,0px)]",
        "top-[min(var(--kf-ta),var(--kf-tb))] right-[min(var(--kf-ra),var(--kf-rb))] bottom-[min(var(--kf-ba),var(--kf-bb))] left-[min(var(--kf-la),var(--kf-lb))]",
        "motion-reduce:transition-none! data-ready:[transition:--kf-la_calc(260ms*var(--kf-speed,1))_var(--ease-house),--kf-ra_calc(260ms*var(--kf-speed,1))_var(--ease-house),--kf-ta_calc(260ms*var(--kf-speed,1))_var(--ease-house),--kf-ba_calc(260ms*var(--kf-speed,1))_var(--ease-house),--kf-lb_calc((260ms+120ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-house)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1)),--kf-rb_calc((260ms+120ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-house)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1)),--kf-tb_calc((260ms+120ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-house)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1)),--kf-bb_calc((260ms+120ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-house)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1))]",
        "motion-reduce:[transition:none]!"
      ),
      className
    )}
    {...props}
  />
    </>;
}
export {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem
};
