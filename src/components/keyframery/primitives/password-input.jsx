"use client";
import {
  PasswordInput as PasswordInputRoot,
  PasswordInputControl as PasswordInputControlPart,
  PasswordInputToggle as PasswordInputTogglePart
} from "@ui-sdk/react/password-input";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/password-input";
const keyframes = "@keyframes kf-password-reveal{from{filter:blur(5px);opacity:.35;letter-spacing:.12em}to{filter:none;opacity:1;letter-spacing:normal}}";
function PasswordInput({ className, ...props }) {
  return <PasswordInputRoot
    className={withClass(
      cn(
        "outline-offset-[calc(10px*var(--kf-flourish,1))] has-[input:focus-visible]:outline-offset-0",
        "[transition:outline-offset_calc(160ms*var(--kf-speed,1))_var(--ease-house),outline-width_calc(160ms*var(--kf-speed,1))_var(--ease-house),outline-color_0s_linear_calc(160ms*var(--kf-speed,1)),box-shadow_calc(150ms*var(--kf-speed,1))_var(--ease-house),background-color_calc(150ms*var(--kf-speed,1))_var(--ease-house)] has-[input:focus-visible]:[transition:outline-offset_calc(900ms*var(--kf-speed,1))_var(--ease-spring),outline-width_calc(900ms*var(--kf-speed,1))_var(--ease-spring),outline-color_calc(700ms*var(--kf-speed,1))_var(--ease-house),box-shadow_calc(150ms*var(--kf-speed,1))_var(--ease-house),background-color_calc(150ms*var(--kf-speed,1))_var(--ease-house)]",
        "motion-reduce:[transition:none]!"
      ),
      className
    )}
    {...props}
  />;
}
function PasswordInputControl({
  className,
  ...props
}) {
  return <>
      <style href="kf-password-reveal" precedence="default">
        {keyframes}
      </style>
      <PasswordInputControlPart
    className={withClass("data-visible:animate-[kf-password-reveal_calc(420ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-house)] motion-reduce:animate-none!", className)}
    {...props}
  />
    </>;
}
function PasswordInputToggle({
  className,
  ...props
}) {
  return <PasswordInputTogglePart
    className={withClass(
      cn(
        "[transition:scale_calc(260ms*var(--kf-speed,1))_var(--ease-pop),color_calc(150ms*var(--kf-speed,1)),background-color_calc(150ms*var(--kf-speed,1))] active:scale-[calc(1-0.14*var(--kf-flourish,1))]",
        "[&_svg]:[transition:scale_calc(440ms*var(--kf-speed,1))_var(--ease-pop),rotate_calc(440ms*var(--kf-speed,1))_var(--ease-pop),opacity_calc(200ms*var(--kf-speed,1))_var(--ease-house)]",
        "[&_svg]:starting:scale-[calc(1-0.6*var(--kf-flourish,1))] [&_svg]:starting:-rotate-[calc(90deg*var(--kf-flourish,1))] [&_svg]:starting:opacity-0",
        "motion-reduce:[transition:none]! motion-reduce:[&_svg]:[transition:none]"
      ),
      className
    )}
    {...props}
  />;
}
export {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle
};
