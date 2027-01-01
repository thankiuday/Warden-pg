"use client";
import {
  AlertDialogBackdrop as AlertDialogBackdropPart,
  AlertDialogClose as AlertDialogClosePart,
  AlertDialogContent as AlertDialogContentPart,
  AlertDialogTrigger as AlertDialogTriggerPart
} from "@ui-sdk/react/alert-dialog";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/alert-dialog";
const press = "transition-[scale] duration-[calc(200ms*var(--kf-speed,1))] ease-pop not-data-disabled:not-data-pending:active:scale-[calc(1-0.04*var(--kf-flourish,1))] motion-reduce:transition-none!";
const cascadeKeyframes = "@keyframes kf-cascade{from{opacity:0;translate:0 8px;filter:blur(4px)}}@media (prefers-reduced-motion:reduce){@keyframes kf-cascade{from{opacity:0}}}";
const cascade = cn(
  "[&>*:not([data-slot$=-close],[data-slot$=-arrow])]:animate-[kf-cascade_calc(420ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)_backwards]",
  "[&>*:not([data-slot$=-close],[data-slot$=-arrow])]:[animation-delay:calc((calc(40ms*var(--kf-speed,1))+(min(sibling-index(),10)-1)*calc(40ms*var(--kf-speed,1)))*var(--kf-flourish,1))]",
  "motion-reduce:[&>*]:animate-none"
);
function AlertDialogTrigger({ className, ...props }) {
  return <AlertDialogTriggerPart className={withClass(press, className)} {...props} />;
}
function AlertDialogClose({ className, ...props }) {
  return <AlertDialogClosePart className={withClass(press, className)} {...props} />;
}
function AlertDialogBackdrop({ className, ...props }) {
  return <AlertDialogBackdropPart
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
function AlertDialogContent({
  className,
  ...props
}) {
  return <>
      <style href="kf-cascade" precedence="default">
        {cascadeKeyframes}
      </style>
      <AlertDialogContentPart
    className={withClass(
      cn(
        "group/alert-dialog transition-[opacity,scale,translate,filter] duration-[calc(420ms*var(--kf-speed,1))] ease-spring",
        "data-starting-style:translate-y-[calc(0.5rem+1rem*var(--kf-flourish,1))] data-starting-style:scale-[calc(0.95-0.05*var(--kf-flourish,1))] data-starting-style:opacity-0 data-starting-style:blur-[calc(8px*var(--kf-flourish,1))]",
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
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogTrigger
};
