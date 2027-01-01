"use client";
import {
  DrawerClose as DrawerClosePart,
  DrawerContent as DrawerContentPart,
  DrawerTrigger as DrawerTriggerPart
} from "@ui-sdk/react/drawer";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/drawer";
const press = "transition-[scale] duration-[calc(200ms*var(--kf-speed,1))] ease-pop not-data-disabled:not-data-pending:active:scale-[calc(1-0.04*var(--kf-flourish,1))] motion-reduce:transition-none!";
const cascadeKeyframes = "@keyframes kf-cascade{from{opacity:0;translate:0 8px;filter:blur(4px)}}@media (prefers-reduced-motion:reduce){@keyframes kf-cascade{from{opacity:0}}}";
function DrawerTrigger({ className, ...props }) {
  return <DrawerTriggerPart className={withClass(press, className)} {...props} />;
}
function DrawerClose({ className, ...props }) {
  return <DrawerClosePart className={withClass(press, className)} {...props} />;
}
function DrawerContent({ className, ...props }) {
  return <>
      <style href="kf-cascade" precedence="default">
        {cascadeKeyframes}
      </style>
      <DrawerContentPart
    className={withClass(
      cn(
        "[&>*:not([data-slot$=-close],[data-slot$=-arrow])]:animate-[kf-cascade_calc(420ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)_backwards]",
        "[&>*:not([data-slot$=-close],[data-slot$=-arrow])]:[animation-delay:calc((calc(60ms*var(--kf-speed,1))+(min(sibling-index(),10)-1)*calc(40ms*var(--kf-speed,1)))*var(--kf-flourish,1))]",
        /* While the sheet is dragged away, what is inside fades back with it. --drawer-progress
           does not inherit, so it is copied into a variable that does. */
        "[--kf-sheet-progress:var(--drawer-progress,1)] *:opacity-[calc(0.55+var(--kf-sheet-progress,1)*0.45)]",
        "motion-reduce:[&>*]:animate-none"
      ),
      className
    )}
    {...props}
  />
    </>;
}
export {
  DrawerClose,
  DrawerContent,
  DrawerTrigger
};
