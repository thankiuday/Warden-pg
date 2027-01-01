"use client";
import {
  ComboboxChip as ComboboxChipPart,
  ComboboxChipRemove as ComboboxChipRemovePart,
  ComboboxClear as ComboboxClearPart,
  ComboboxContent as ComboboxContentPart,
  ComboboxCreate as ComboboxCreatePart,
  ComboboxItem as ComboboxItemPart,
  ComboboxList as ComboboxListPart,
  ComboboxSelectAll as ComboboxSelectAllPart,
  ComboboxTrigger as ComboboxTriggerPart
} from "@ui-sdk/react/combobox";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/combobox";
const press = "transition-[scale,color,background-color,opacity] duration-[calc(200ms*var(--kf-speed,1))] ease-pop active:scale-[calc(1-0.1*var(--kf-flourish,1))] motion-reduce:transition-none!";
const row = cn(
  "transition-[opacity,translate,filter] duration-[calc(420ms*var(--kf-speed,1)*var(--kf-flourish,1))] ease-spring [transition-delay:calc((min(sibling-index(),10)-1)*calc(32ms*var(--kf-speed,1))*var(--kf-flourish,1))]",
  "group-data-starting-style/kf-content:translate-y-2 group-data-starting-style/kf-content:opacity-0 group-data-starting-style/kf-content:blur-[4px]",
  "group-data-ending-style/kf-content:[transition-delay:0ms]",
  "group-data-starting-style/kf-content:transition-none",
  "data-highlighted:[anchor-name:--kf-hl]",
  "motion-reduce:transition-none!"
);
function ComboboxContent({ className, ...props }) {
  return <ComboboxContentPart
    className={withClass(
      cn(
        "group/kf-content origin-(--transform-origin) transition-[opacity,scale,translate,filter] duration-[calc(380ms*var(--kf-speed,1))] ease-spring",
        "data-starting-style:scale-[calc(0.95-0.09*var(--kf-flourish,1))] data-starting-style:opacity-0 data-starting-style:blur-[calc(6px*var(--kf-flourish,1))]",
        "data-[side=bottom]:data-starting-style:-translate-y-2 data-[side=top]:data-starting-style:translate-y-2",
        "data-[side=left]:data-starting-style:translate-x-2 data-[side=right]:data-starting-style:-translate-x-2",
        /* As a sheet it slides up from the bottom edge instead, so no unfold, blur or nudge toward a trigger. */
        "data-[presentation=sheet]:data-starting-style:scale-100 data-[presentation=sheet]:data-starting-style:blur-none data-[presentation=sheet]:data-starting-style:translate-none data-[presentation=sheet]:data-ending-style:scale-100 data-[presentation=sheet]:data-ending-style:blur-none data-[presentation=sheet]:data-ending-style:translate-none",
        "data-ending-style:scale-[0.96] data-ending-style:opacity-0 data-ending-style:blur-[calc(2px*var(--kf-flourish,1))] data-ending-style:duration-[calc(150ms*var(--kf-speed,1))] data-ending-style:ease-house",
        "motion-reduce:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
function ComboboxList({ className, ...props }) {
  return <ComboboxListPart
    className={withClass(
      cn(
        "relative isolate [anchor-scope:--kf-hl]",
        "before:pointer-events-none before:absolute before:-z-10 before:bg-[color-mix(in_oklch,currentColor_9%,transparent)] before:opacity-0",
        "before:[position-anchor:--kf-hl] before:top-[anchor(top)] before:right-[anchor(right)] before:bottom-[anchor(bottom)] before:left-[anchor(left)]",
        "before:transition-[top,right,bottom,left,opacity] before:duration-[calc(260ms*var(--kf-speed,1))] before:ease-spring",
        "has-[[data-highlighted]]:before:opacity-100",
        "motion-reduce:before:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
function ComboboxItem({ className, ...props }) {
  return <ComboboxItemPart className={withClass(row, className)} {...props} />;
}
function ComboboxCreate({ className, ...props }) {
  return <ComboboxCreatePart className={withClass(row, className)} {...props} />;
}
function ComboboxSelectAll({ className, ...props }) {
  return <ComboboxSelectAllPart className={withClass(row, className)} {...props} />;
}
function ComboboxTrigger({ className, ...props }) {
  return <ComboboxTriggerPart
    className={withClass(
      cn(
        press,
        "[&_svg]:transition-[rotate] [&_svg]:duration-[calc(280ms*var(--kf-speed,1))] [&_svg]:ease-spring data-open:[&_svg]:rotate-180 motion-reduce:[&_svg]:transition-none"
      ),
      className
    )}
    {...props}
  />;
}
function ComboboxClear({ className, ...props }) {
  return <ComboboxClearPart
    className={withClass(
      cn(
        press,
        "duration-[calc(360ms*var(--kf-speed,1))] starting:scale-[calc(1-0.5*var(--kf-flourish,1))] starting:opacity-0"
      ),
      className
    )}
    {...props}
  />;
}
function ComboboxChip({ className, ...props }) {
  return <ComboboxChipPart
    className={withClass("transition-[scale,opacity] duration-[calc(380ms*var(--kf-speed,1))] ease-pop starting:scale-[calc(1-0.5*var(--kf-flourish,1))] starting:opacity-0 motion-reduce:transition-none!", className)}
    {...props}
  />;
}
function ComboboxChipRemove({ className, ...props }) {
  return <ComboboxChipRemovePart className={withClass(press, className)} {...props} />;
}
export {
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxClear,
  ComboboxContent,
  ComboboxCreate,
  ComboboxItem,
  ComboboxList,
  ComboboxSelectAll,
  ComboboxTrigger
};
