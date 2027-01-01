"use client";
export * from "@/components/keyframery/primitives/separator";
import {
  Separator as SeparatorPrimitive,
  SeparatorLabel as SeparatorLabelPrimitive
} from "@/components/keyframery/primitives/separator";
import { Speed } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function Separator({ speed, className, ...props }) {
  return <Speed speed={speed}>
      <SeparatorPrimitive
    className={withClass(
      cn(
        "shrink-0 bg-[var(--separator-line,var(--border))]",
        "data-[orientation=horizontal]:h-[var(--separator-thickness,1px)] data-[orientation=horizontal]:w-full",
        "data-[orientation=vertical]:w-[var(--separator-thickness,1px)]",
        props.orientation === "vertical" && "self-stretch",
        "[[data-slot=separator-label]+&]:flex-1 has-[+[data-slot=separator-label]]:flex-1"
      ),
      className
    )}
    {...props}
  />
    </Speed>;
}
function SeparatorLabel({ className, ...props }) {
  return <SeparatorLabelPrimitive
    className={cn("shrink-0 px-[var(--separator-label-gap,0.75rem)] text-[length:var(--separator-font,12px)] leading-none text-[color:var(--separator-ink,var(--muted-foreground))]", className)}
    {...props}
  />;
}
export {
  Separator,
  SeparatorLabel
};
