"use client";
import { Separator as SeparatorPart } from "@ui-sdk/react/separator";
import { cn } from "@/lib/utils";
export * from "@ui-sdk/react/separator";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
const keyframes = "@keyframes kf-separator-x{from{scale:0 1}}@keyframes kf-separator-y{from{scale:1 0}}@keyframes kf-separator-label{from{opacity:0;scale:0.9;filter:blur(4px)}}";
function Separator({ className, ...props }) {
  return <>
      <style href="kf-separator" precedence="default">
        {keyframes}
      </style>
      <SeparatorPart
    className={withClass(
      cn(
        "origin-center motion-reduce:animate-none! animate-[kf-separator-x_calc(720ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)_backwards]",
        "data-[orientation=vertical]:origin-top data-[orientation=vertical]:animate-[kf-separator-y_calc(640ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)_backwards]",
        "has-[+[data-slot=separator-label]]:origin-right [[data-slot=separator-label]+&]:origin-left",
        "[animation-delay:calc((min(sibling-index(),10)-1)*calc(40ms*var(--kf-speed,1))*var(--kf-flourish,1))]",
        "motion-reduce:animate-none!"
      ),
      className
    )}
    {...props}
  />
    </>;
}
function SeparatorLabel({ className, ...props }) {
  return <span
    data-slot="separator-label"
    className={cn(
      "motion-reduce:animate-none! animate-[kf-separator-label_calc(420ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-house)_calc(320ms*var(--kf-speed,1)*var(--kf-flourish,1))_backwards]",
      "motion-reduce:animate-none!",
      className
    )}
    {...props}
  />;
}
export {
  Separator,
  SeparatorLabel
};
