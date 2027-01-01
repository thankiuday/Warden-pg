"use client";
import { createParts } from "@ui-sdk/react/primitive";
import { alert } from "@/components/keyframery/core/alert-core";
import { cn } from "@/lib/utils";
function withClass(className, ...base) {
  return typeof className === "function" ? (state) => cn(...base, className(state)) : cn(...base, className);
}
const {
  Root: AlertRoot,
  Title: AlertTitlePart,
  Description: AlertDescriptionPart,
  Close: AlertClosePart
} = createParts(alert, { root: "div", title: "div", description: "div", close: "button" });
const keyframes = "@keyframes kf-alert-rise{from{opacity:0;translate:0 6px;filter:blur(4px)}}@keyframes kf-alert-pop{from{opacity:0;scale:0.4}}@keyframes kf-alert-draw{from{stroke-dasharray:80;stroke-dashoffset:80}to{stroke-dasharray:80;stroke-dashoffset:0}}@media (prefers-reduced-motion:reduce){@keyframes kf-alert-rise{from{opacity:0}}@keyframes kf-alert-pop{from{opacity:0}}@keyframes kf-alert-draw{from{opacity:1}}}";
function Alert({ className, children, ...props }) {
  return <>
      <style href="kf-alert" precedence="default">
        {keyframes}
      </style>
      <AlertRoot
    className={withClass(
      className,
      "group/alert [interpolate-size:allow-keywords]",
      "transition-[opacity,translate,scale,filter,height,padding-block,margin-block] duration-[calc(520ms*var(--kf-speed,1))] ease-spring",
      "data-starting-style:-translate-y-[calc(0.5rem+0.25rem*var(--kf-flourish,1))] data-starting-style:scale-[0.96] data-starting-style:opacity-0 data-starting-style:blur-[calc(6px*var(--kf-flourish,1))]",
      "data-ending-style:h-0 data-ending-style:overflow-hidden data-ending-style:py-0 data-ending-style:my-0",
      "data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-ending-style:blur-[calc(4px*var(--kf-flourish,1))]",
      "data-ending-style:duration-[calc(260ms*var(--kf-speed,1))] data-ending-style:ease-house",
      /* The icon: pops in, then draws. */
      "[&>svg]:origin-center [&>svg]:animate-[kf-alert-pop_calc(460ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-pop)_backwards] [&>svg]:[animation-delay:calc(70ms*var(--kf-speed,1)*var(--kf-flourish,1))]",
      "[&>svg_*]:animate-[kf-alert-draw_calc(620ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-house)_backwards] [&>svg_*]:[animation-delay:calc(170ms*var(--kf-speed,1)*var(--kf-flourish,1))]",
      "motion-reduce:transition-none! motion-reduce:[&>svg]:animate-none motion-reduce:[&>svg_*]:animate-none"
    )}
    {...props}
  >
        {children}
      </AlertRoot>
    </>;
}
const rise = "animate-[kf-alert-rise_calc(480ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)_backwards] motion-reduce:animate-none";
function AlertTitle({ className, ...props }) {
  return <AlertTitlePart className={withClass(className, rise, "[animation-delay:calc(110ms*var(--kf-speed,1)*var(--kf-flourish,1))]")} {...props} />;
}
function AlertDescription({ className, ...props }) {
  return <AlertDescriptionPart className={withClass(className, rise, "[animation-delay:calc(170ms*var(--kf-speed,1)*var(--kf-flourish,1))]")} {...props} />;
}
function AlertClose({ className, ...props }) {
  return <AlertClosePart
    className={withClass(
      className,
      rise,
      "[animation-delay:calc(200ms*var(--kf-speed,1)*var(--kf-flourish,1))]",
      "transition-[scale] duration-[calc(200ms*var(--kf-speed,1))] ease-pop active:scale-[calc(1-0.12*var(--kf-flourish,1))] motion-reduce:transition-none"
    )}
    {...props}
  />;
}
export {
  Alert,
  AlertClose,
  AlertDescription,
  AlertTitle
};
