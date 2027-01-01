"use client";
import {
  TooltipContent as TooltipContentPart,
  TooltipTrigger as TooltipTriggerPart
} from "@ui-sdk/react/tooltip";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/tooltip";
function TooltipTrigger({ className, ...props }) {
  return <TooltipTriggerPart
    className={withClass("transition-[scale] duration-[calc(200ms*var(--kf-speed,1))] ease-pop not-data-disabled:active:scale-[calc(1-0.04*var(--kf-flourish,1))] motion-reduce:transition-none!", className)}
    {...props}
  />;
}
function TooltipContent({
  className,
  ...props
}) {
  return <TooltipContentPart
    className={withClass(
      cn(
        "origin-(--transform-origin) transition-[opacity,scale,translate,filter] duration-[calc(300ms*var(--kf-speed,1))] ease-pop",
        "data-[side=bottom]:[--kf-from:0_-8px] data-[side=left]:[--kf-from:8px_0] data-[side=right]:[--kf-from:-8px_0] data-[side=top]:[--kf-from:0_8px]",
        "data-starting-style:[translate:var(--kf-from,0_0)] data-starting-style:scale-[calc(0.95-0.25*var(--kf-flourish,1))] data-starting-style:opacity-0 data-starting-style:blur-[calc(4px*var(--kf-flourish,1))]",
        "data-ending-style:scale-[calc(0.95-0.05*var(--kf-flourish,1))] data-ending-style:opacity-0 data-ending-style:duration-[calc(150ms*var(--kf-speed,1))] data-ending-style:ease-house",
        "data-instant:transition-none",
        "motion-reduce:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
export {
  TooltipContent,
  TooltipTrigger
};
