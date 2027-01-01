"use client";
import {
  FileInputDropzone as FileInputDropzonePart,
  FileInputItem as FileInputItemPart,
  FileInputItemRemove as FileInputItemRemovePart,
  FileInputTrigger as FileInputTriggerPart
} from "@ui-sdk/react/file-input";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/file-input";
function FileInputDropzone({
  className,
  ...props
}) {
  return <FileInputDropzonePart
    className={withClass(
      cn(
        "[transition:translate_calc(460ms*var(--kf-speed,1))_var(--ease-spring),scale_calc(460ms*var(--kf-speed,1))_var(--ease-spring),border-color_calc(150ms*var(--kf-speed,1))_var(--ease-house),background-color_calc(150ms*var(--kf-speed,1))_var(--ease-house),box-shadow_calc(200ms*var(--kf-speed,1))_var(--ease-house)]",
        "data-dragging:-translate-y-[calc(0.375rem*var(--kf-flourish,1))] data-dragging:scale-[calc(1+0.02*var(--kf-flourish,1))]",
        "motion-reduce:[transition:none]!"
      ),
      className
    )}
    {...props}
  />;
}
function FileInputTrigger({ className, ...props }) {
  return <FileInputTriggerPart
    className={withClass(
      cn(
        "[transition:scale_calc(260ms*var(--kf-speed,1))_var(--ease-pop),translate_calc(260ms*var(--kf-speed,1))_var(--ease-pop),box-shadow_calc(120ms*var(--kf-speed,1))_var(--ease-house),background-color_calc(120ms*var(--kf-speed,1))_var(--ease-house)] active:scale-[calc(1-0.04*var(--kf-flourish,1))]",
        "motion-reduce:[transition:none]!"
      ),
      className
    )}
    {...props}
  />;
}
function FileInputItem({ className, ...props }) {
  return <FileInputItemPart
    className={withClass(
      cn(
        "transition-[opacity,translate,filter] duration-[calc(420ms*var(--kf-speed,1))] ease-spring [transition-delay:calc((min(sibling-index(),10)-1)*calc(32ms*var(--kf-speed,1)*var(--kf-flourish,1)))]",
        "starting:translate-y-[calc(0.5rem*var(--kf-flourish,1))] starting:opacity-0 starting:blur-[calc(4px*var(--kf-flourish,1))]",
        "motion-reduce:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
function FileInputItemRemove({
  className,
  ...props
}) {
  return <FileInputItemRemovePart
    className={withClass(
      cn(
        "[transition:scale_calc(260ms*var(--kf-speed,1))_var(--ease-pop),color_calc(150ms*var(--kf-speed,1)),background-color_calc(150ms*var(--kf-speed,1))] active:scale-[calc(1-0.18*var(--kf-flourish,1))]",
        "motion-reduce:[transition:none]!"
      ),
      className
    )}
    {...props}
  />;
}
export {
  FileInputDropzone,
  FileInputItem,
  FileInputItemRemove,
  FileInputTrigger
};
