"use client";
import { Button as ButtonPart } from "@ui-sdk/react/button";
import { Input as InputPart } from "@ui-sdk/react/input";
import { createParts, usePart } from "@ui-sdk/react/primitive";
import { Textarea as TextareaPart } from "@ui-sdk/react/textarea";
import { inputGroup } from "@/components/keyframery/core/input-group-core";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
const {
  Root: InputGroupRoot,
  Addon: InputGroupAddonPart,
  Text: InputGroupTextPart
} = createParts(inputGroup, { root: "div", addon: "div", text: "span" });
const ringMotion = cn(
  "outline-offset-[calc(10px*var(--kf-flourish,1))] data-focus-visible:outline-offset-0",
  "[transition:outline-offset_calc(160ms*var(--kf-speed,1))_var(--ease-house),outline-width_calc(160ms*var(--kf-speed,1))_var(--ease-house),outline-color_0s_linear_calc(160ms*var(--kf-speed,1)),box-shadow_calc(150ms*var(--kf-speed,1))_var(--ease-house),background-color_calc(150ms*var(--kf-speed,1))_var(--ease-house)]",
  "data-focus-visible:[transition:outline-offset_calc(900ms*var(--kf-speed,1))_var(--ease-spring),outline-width_calc(900ms*var(--kf-speed,1))_var(--ease-spring),outline-color_calc(700ms*var(--kf-speed,1))_var(--ease-house),box-shadow_calc(150ms*var(--kf-speed,1))_var(--ease-house),background-color_calc(150ms*var(--kf-speed,1))_var(--ease-house)]",
  "motion-reduce:[transition:none]!"
);
const filledOnly = cn(
  "[&_[data-show=filled]]:[transition:scale_calc(320ms*var(--kf-speed,1))_var(--ease-pop),opacity_calc(180ms*var(--kf-speed,1))_var(--ease-house),rotate_calc(320ms*var(--kf-speed,1))_var(--ease-pop),visibility_calc(180ms*var(--kf-speed,1))]",
  "not-data-filled:[&_[data-show=filled]]:invisible not-data-filled:[&_[data-show=filled]]:pointer-events-none not-data-filled:[&_[data-show=filled]]:scale-[calc(1-0.5*var(--kf-flourish,1))] not-data-filled:[&_[data-show=filled]]:opacity-0 not-data-filled:[&_[data-show=filled]]:rotate-[calc(-45deg*var(--kf-flourish,1))]",
  "not-data-filled:[&_[data-show=filled]]:[transition-duration:calc(140ms*var(--kf-speed,1))]",
  "motion-reduce:[&_[data-show=filled]]:[transition:none]!"
);
function InputGroup({ className, ...props }) {
  return <InputGroupRoot className={withClass(
    cn(
      "group/input-group relative",
      ringMotion,
      filledOnly
    ),
    className
  )} {...props} />;
}
function InputGroupAddon({ className, ...props }) {
  return <InputGroupAddonPart
    className={withClass(
      cn(
        "data-[align=inline-start]:order-first data-[align=inline-end]:order-last data-[align=block-start]:order-first data-[align=block-end]:order-last",
        "[&>svg]:[transition:color_calc(150ms*var(--kf-speed,1))_var(--ease-house)] motion-reduce:[&>svg]:[transition:none]"
      ),
      className
    )}
    {...props}
  />;
}
function InputGroupText({ className, ...props }) {
  return <InputGroupTextPart className={className} {...props} />;
}
function Roll({ value }) {
  const digits = String(Math.max(0, value)).split("");
  return <span className="inline-flex h-[1lh] overflow-hidden tabular-nums" aria-hidden="true">
      {digits.map((digit, index) => <span
    key={digits.length - index}
    style={{ "--d": Number(digit) }}
    className="flex flex-col [translate:0_calc(var(--d)*-1lh)] [transition:translate_calc(500ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)] motion-reduce:[transition:none]! starting:opacity-0"
  >
          {Array.from({ length: 10 }, (_, d) => <span key={d} className="h-[1lh]">
              {d}
            </span>)}
        </span>)}
    </span>;
}
function InputGroupCount({
  show,
  className,
  children,
  ...props
}) {
  return usePart(
    inputGroup,
    "count",
    { show },
    {
      ...props,
      className: withClass("inline-flex items-center tabular-nums", className),
      children: children ?? ((state) => <>
            <Roll value={state.value} />
            {state.max && show !== "left" ? <span aria-hidden="true">/{state.max}</span> : null}
            <span className="sr-only">
              {show === "left" ? `${state.value} characters left` : `${state.length} characters${state.max ? ` of ${state.max}` : ""}`}
            </span>
          </>)
    },
    "span"
  );
}
function InputGroupInput(props) {
  return <InputPart {...props} />;
}
function InputGroupTextarea(props) {
  return <TextareaPart {...props} />;
}
function InputGroupButton({ type = "button", ...props }) {
  return <ButtonPart type={type} {...props} />;
}
export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupCount,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea
};
