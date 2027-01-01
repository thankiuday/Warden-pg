"use client";
import {
  Checkbox as CheckboxPart,
  CheckboxIndicator as CheckboxIndicatorPart
} from "@ui-sdk/react/checkbox";
import { cn } from "@/lib/utils";
export * from "@ui-sdk/react/checkbox";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function Checkbox({ className, ...props }) {
  return <CheckboxPart
    className={withClass(
      cn(
        "transition-[scale] duration-[calc(200ms*var(--kf-speed,1))] ease-pop motion-reduce:transition-none!",
        "not-data-disabled:not-data-readonly:active:scale-[calc(1-0.14*var(--kf-flourish,1))]"
      ),
      className
    )}
    {...props}
  />;
}
function CheckboxIndicator({
  className,
  ...props
}) {
  return <CheckboxIndicatorPart
    className={withClass(
      cn(
        "transition-[scale,opacity] duration-[calc(480ms*var(--kf-speed,1))] ease-pop",
        "data-starting-style:scale-[calc(1-0.5*var(--kf-flourish,1))] data-starting-style:opacity-0",
        "data-ending-style:scale-[calc(1-0.4*var(--kf-flourish,1))] data-ending-style:opacity-0 data-ending-style:duration-[calc(150ms*var(--kf-speed,1))] data-ending-style:ease-house",
        "[&_:is(path,line,polyline)]:[stroke-dasharray:var(--kf-dash,30)] [&_:is(path,line,polyline)]:[stroke-dashoffset:0]",
        "[&_:is(path,line,polyline)]:starting:[stroke-dashoffset:var(--kf-dash,30)]",
        "[&_:is(path,line,polyline)]:[transition:stroke-dashoffset_calc(260ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-house)_calc(70ms*var(--kf-speed,1)*var(--kf-flourish,1))]",
        "motion-reduce:transition-none! motion-reduce:[&_:is(path,line,polyline)]:[transition:none]"
      ),
      className
    )}
    {...props}
  />;
}
export {
  Checkbox,
  CheckboxIndicator
};
