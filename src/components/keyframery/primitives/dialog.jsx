"use client";
import {
  DialogBackdrop as DialogBackdropPart,
  DialogClose as DialogClosePart,
  DialogContent as DialogContentPart,
  DialogTrigger as DialogTriggerPart
} from "@ui-sdk/react/dialog";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/dialog";
const press = "transition-[scale] duration-[calc(200ms*var(--kf-speed,1))] ease-pop not-data-disabled:not-data-pending:active:scale-[calc(1-0.04*var(--kf-flourish,1))] motion-reduce:transition-none!";
const cascadeKeyframes = "@keyframes kf-cascade{from{opacity:0;translate:0 8px;filter:blur(4px)}}@media (prefers-reduced-motion:reduce){@keyframes kf-cascade{from{opacity:0}}}";
const cascade = cn(
  "[&>*:not([data-slot$=-close],[data-slot$=-arrow])]:animate-[kf-cascade_calc(420ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)_backwards]",
  "[&>*:not([data-slot$=-close],[data-slot$=-arrow])]:[animation-delay:calc((calc(40ms*var(--kf-speed,1))+(min(sibling-index(),10)-1)*calc(40ms*var(--kf-speed,1)))*var(--kf-flourish,1))]",
  "motion-reduce:[&>*]:animate-none"
);
function DialogTrigger({ className, ...props }) {
  return <DialogTriggerPart className={withClass(press, className)} {...props} />;
}
function DialogClose({ className, ...props }) {
  return <DialogClosePart className={withClass(press, className)} {...props} />;
}
function DialogBackdrop({ className, ...props }) {
  return <DialogBackdropPart
    className={withClass(
      cn(
        "backdrop-blur-[4px] transition-[opacity,backdrop-filter] duration-[calc(380ms*var(--kf-speed,1))] ease-house",
        "data-starting-style:opacity-0 data-starting-style:backdrop-blur-none",
        "data-ending-style:opacity-0 data-ending-style:backdrop-blur-none data-ending-style:duration-[calc(180ms*var(--kf-speed,1))]",
        "motion-reduce:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
function DialogContent({
  className,
  ...props
}) {
  return <>
      <style href="kf-cascade" precedence="default">
        {cascadeKeyframes}
      </style>
      <DialogContentPart
    className={withClass(
      cn(
        "group/dialog transition-[opacity,scale,translate,filter] duration-[calc(420ms*var(--kf-speed,1))] ease-spring",
        "data-starting-style:translate-y-[calc(8px+16px*var(--kf-flourish,1))] data-starting-style:scale-[calc(0.95-0.05*var(--kf-flourish,1))] data-starting-style:opacity-0 data-starting-style:blur-[calc(8px*var(--kf-flourish,1))]",
        /* As a sheet it slides up from the bottom edge instead, so no unfold, blur or nudge toward a trigger. */
        "data-[presentation=sheet]:data-starting-style:scale-100 data-[presentation=sheet]:data-starting-style:blur-none data-[presentation=sheet]:data-starting-style:translate-none data-[presentation=sheet]:data-ending-style:scale-100 data-[presentation=sheet]:data-ending-style:blur-none data-[presentation=sheet]:data-ending-style:translate-none",
        "data-ending-style:translate-y-2 data-ending-style:scale-[0.96] data-ending-style:opacity-0 data-ending-style:blur-[calc(4px*var(--kf-flourish,1))] data-ending-style:duration-[calc(180ms*var(--kf-speed,1))] data-ending-style:ease-house",
        "data-nested-open:scale-[0.95] data-nested-open:opacity-70",
        cascade,
        "motion-reduce:transition-none!"
      ),
      className
    )}
    {...props}
  />
    </>;
}
export {
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTrigger
};
