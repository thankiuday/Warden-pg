"use client";
export * from "@/components/keyframery/primitives/spinner";
import { Spinner as SpinnerPrimitive } from "@/components/keyframery/primitives/spinner";
import { Speed } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(className, ...base) {
  return typeof className === "function" ? (state) => cn(...base, className(state)) : cn(...base, className);
}
const sizes = {
  sm: "size-[var(--spinner-diameter,0.875rem)]",
  md: "size-[var(--spinner-diameter,1rem)]",
  lg: "size-[var(--spinner-diameter,1.5rem)]"
};
function Spinner({
  size = "md",
  speed,
  className,
  ...props
}) {
  return <Speed speed={speed}>
      <SpinnerPrimitive className={withClass(
    className,
    sizes[size],
    "text-[color:var(--spinner-ink,currentColor)] opacity-[var(--spinner-opacity,1)]",
    "[&_circle]:[stroke-width:var(--spinner-ring-stroke,2.5)] [&_line]:[stroke-width:var(--spinner-spoke-stroke,2.25)]",
    "[&_circle:first-child]:[stroke:var(--spinner-track,currentColor)] [&_circle:first-child]:opacity-[var(--spinner-track-opacity,0.16)]",
    "[&_circle+circle]:[stroke-linecap:var(--spinner-cap,round)] [&_line]:[stroke-linecap:var(--spinner-cap,round)]"
  )} {...props} />
    </Speed>;
}
export {
  Spinner
};
