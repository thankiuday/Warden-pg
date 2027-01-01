"use client";
import {
  FieldControl as FieldControlPart,
  FieldError as FieldErrorPart
} from "@ui-sdk/react/field";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/field";
function FieldControl({ className, ...props }) {
  return <FieldControlPart
    className={withClass(
      cn(
        "outline-offset-[calc(10px*var(--kf-flourish,1))] focus-visible:outline-offset-0",
        "[transition:outline-offset_calc(160ms*var(--kf-speed,1))_var(--ease-house),outline-width_calc(160ms*var(--kf-speed,1))_var(--ease-house),outline-color_0s_linear_calc(160ms*var(--kf-speed,1)),box-shadow_calc(150ms*var(--kf-speed,1))_var(--ease-house),background-color_calc(150ms*var(--kf-speed,1))_var(--ease-house)] focus-visible:[transition:outline-offset_calc((150ms+750ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-spring),outline-width_calc((150ms+750ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-spring),outline-color_calc((150ms+550ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-house),box-shadow_calc(150ms*var(--kf-speed,1))_var(--ease-house),background-color_calc(150ms*var(--kf-speed,1))_var(--ease-house)]",
        "motion-reduce:[transition:none]!"
      ),
      className
    )}
    {...props}
  />;
}
function FieldError({ className, ...props }) {
  return <FieldErrorPart
    className={withClass(
      cn(
        "overflow-hidden [interpolate-size:allow-keywords]",
        "[transition:height_calc(520ms*var(--kf-speed,1))_var(--ease-house),margin_calc(520ms*var(--kf-speed,1))_var(--ease-house),opacity_calc(420ms*var(--kf-speed,1))_var(--ease-house),translate_calc(760ms*var(--kf-speed,1))_var(--ease-spring),filter_calc(520ms*var(--kf-speed,1))_var(--ease-house)]",
        "starting:h-0 starting:translate-y-[calc(1rem*var(--kf-flourish,1))] starting:opacity-0 starting:blur-[calc(4px*var(--kf-flourish,1))]",
        "motion-reduce:[transition:none]!"
      ),
      className
    )}
    {...props}
  />;
}
export {
  FieldControl,
  FieldError
};
