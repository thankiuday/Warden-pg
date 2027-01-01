"use client";
import { Switch as SwitchPart, SwitchThumb as SwitchThumbPart } from "@ui-sdk/react/switch";
import { cn } from "@/lib/utils";
export * from "@ui-sdk/react/switch";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function Switch({ className, ...props }) {
  return <SwitchPart
    className={withClass("group/kf-switch relative [--kf-switch-pad:2px] [--kf-switch-thumb:16px]", className)}
    {...props}
  />;
}
function SwitchThumb({ className, ...props }) {
  return <SwitchThumbPart
    className={withClass(
      cn(
        "absolute top-(--kf-switch-pad) bottom-(--kf-switch-pad) w-auto",
        /* Off: hugs the start. On: hugs the end. */
        "left-(--kf-switch-pad) right-[calc(100%-var(--kf-switch-pad)-var(--kf-switch-thumb))]",
        "data-checked:right-(--kf-switch-pad) data-checked:left-[calc(100%-var(--kf-switch-pad)-var(--kf-switch-thumb))]",
        /* Held: 4px wider toward the middle. */
        "group-not-data-disabled/kf-switch:group-not-data-readonly/kf-switch:group-active/kf-switch:right-[calc(100%-var(--kf-switch-pad)-var(--kf-switch-thumb)-4px*var(--kf-flourish,1))]",
        "group-not-data-disabled/kf-switch:group-not-data-readonly/kf-switch:group-active/kf-switch:data-checked:right-(--kf-switch-pad)",
        "group-not-data-disabled/kf-switch:group-not-data-readonly/kf-switch:group-active/kf-switch:data-checked:left-[calc(100%-var(--kf-switch-pad)-var(--kf-switch-thumb)-4px*var(--kf-flourish,1))]",
        /* The leading edge goes first, the trailing edge 80ms later. */
        "data-checked:[transition:right_calc(260ms*var(--kf-speed,1))_var(--ease-spring),left_calc((260ms+160ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-spring)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1)),background-color_calc(200ms*var(--kf-speed,1)),box-shadow_calc(200ms*var(--kf-speed,1))]",
        "data-unchecked:[transition:left_calc(260ms*var(--kf-speed,1))_var(--ease-spring),right_calc((260ms+160ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-spring)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1)),background-color_calc(200ms*var(--kf-speed,1)),box-shadow_calc(200ms*var(--kf-speed,1))]",
        "group-active/kf-switch:[transition:left_calc(200ms*var(--kf-speed,1))_var(--ease-pop),right_calc(200ms*var(--kf-speed,1))_var(--ease-pop),background-color_calc(200ms*var(--kf-speed,1)),box-shadow_calc(200ms*var(--kf-speed,1))]!",
        "motion-reduce:[transition:none]!"
      ),
      className
    )}
    {...props}
  />;
}
export {
  Switch,
  SwitchThumb
};
