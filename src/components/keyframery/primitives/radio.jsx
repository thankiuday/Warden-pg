"use client";
import {
  Radio as RadioPart,
  RadioGroup as RadioGroupPart,
  RadioIndicator as RadioIndicatorPart
} from "@ui-sdk/react/radio";
import { cn } from "@/lib/utils";
export * from "@ui-sdk/react/radio";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function RadioGroup({ className, ...props }) {
  return <RadioGroupPart
    className={withClass(
      cn(
        "relative isolate [anchor-scope:--kf-radio] [--kf-radio-pad:5px]",
        "before:pointer-events-none before:absolute before:-z-10 before:rounded-full before:content-['']",
        "before:bg-[color-mix(in_oklch,currentColor_9%,transparent)]",
        "before:[position-anchor:--kf-radio]",
        "before:top-[calc(anchor(top)-var(--kf-radio-pad))] before:right-[calc(anchor(right)-var(--kf-radio-pad))]",
        "before:bottom-[calc(anchor(bottom)-var(--kf-radio-pad))] before:left-[calc(anchor(left)-var(--kf-radio-pad))]",
        "before:transition-[top,right,bottom,left,opacity] before:duration-[calc(460ms*var(--kf-speed,1))] before:ease-spring",
        "not-has-data-checked:before:opacity-0",
        "motion-reduce:before:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
function Radio({ className, ...props }) {
  return <RadioPart
    className={withClass(
      cn(
        "data-checked:[anchor-name:--kf-radio]",
        "transition-[scale] duration-[calc(200ms*var(--kf-speed,1))] ease-pop motion-reduce:transition-none!",
        "not-data-disabled:not-data-readonly:active:scale-[calc(1-0.14*var(--kf-flourish,1))]"
      ),
      className
    )}
    {...props}
  />;
}
function RadioIndicator({ className, ...props }) {
  return <RadioIndicatorPart
    className={withClass(
      cn(
        "transition-[scale,opacity] duration-[calc(480ms*var(--kf-speed,1))] ease-pop",
        "data-starting-style:scale-[calc(1-0.7*var(--kf-flourish,1))] data-starting-style:opacity-0",
        "data-ending-style:scale-[calc(1-0.6*var(--kf-flourish,1))] data-ending-style:opacity-0 data-ending-style:duration-[calc(150ms*var(--kf-speed,1))] data-ending-style:ease-house",
        "motion-reduce:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
export {
  Radio,
  RadioGroup,
  RadioIndicator
};
