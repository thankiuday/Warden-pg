"use client";
import { Toggle as TogglePart, ToggleGroup as ToggleGroupPart } from "@ui-sdk/react/toggle";
import {
  Toolbar as ToolbarRoot,
  ToolbarButton as ToolbarButtonPart,
  ToolbarLink as ToolbarLinkPart
} from "@ui-sdk/react/toolbar";
import * as React from "react";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/toolbar";
const ITEM = '[data-slot="toolbar-button"],[data-slot="toolbar-link"],[data-slot="toggle"]';
const MARK = "data-kf-toolbar-hl";
const press = cn(
  "[transition:color_calc(150ms*var(--kf-speed,1))_var(--ease-house),background-color_calc(150ms*var(--kf-speed,1))_var(--ease-house),box-shadow_calc(150ms*var(--kf-speed,1))_var(--ease-house),scale_calc(260ms*var(--kf-speed,1))_var(--ease-pop)]",
  "not-data-disabled:active:scale-[calc(1-0.08*var(--kf-flourish,1))] not-data-disabled:active:[transition-duration:calc(100ms*var(--kf-speed,1))]",
  "motion-reduce:[transition:none]!"
);
function mark(root, item) {
  if (!item || item.hasAttribute("data-disabled")) {
    root.setAttribute("data-kf-idle", "");
    return;
  }
  for (const old of root.querySelectorAll(`[${MARK}]`)) if (old !== item) old.removeAttribute(MARK);
  item.setAttribute(MARK, "");
  root.removeAttribute("data-kf-idle");
  if (!root.hasAttribute("data-kf-glide")) setTimeout(() => root.setAttribute("data-kf-glide", ""), 40);
}
function itemFrom(root, target) {
  const item = target instanceof Element ? target.closest(ITEM) : null;
  return item && root.contains(item) ? item : null;
}
function Toolbar({
  className,
  onPointerOver,
  onPointerLeave,
  onFocus,
  onBlur,
  onClick,
  ...props
}) {
  const hovering = React.useRef(false);
  return <ToolbarRoot
    className={withClass(
      cn(
        "relative isolate [anchor-scope:--kf-toolbar-hl]",
        "[&_[data-kf-toolbar-hl]]:[anchor-name:--kf-toolbar-hl]",
        "before:pointer-events-none before:absolute before:-z-10 before:bg-[color-mix(in_oklch,currentColor_9%,transparent)]",
        "before:[position-anchor:--kf-toolbar-hl] before:top-[anchor(top)] before:right-[anchor(right)] before:bottom-[anchor(bottom)] before:left-[anchor(left)]",
        "before:scale-100 before:opacity-100 before:transition-[opacity,scale] before:duration-[calc(200ms*var(--kf-speed,1))] before:ease-house",
        "data-kf-glide:before:[transition:top_calc(360ms*var(--kf-speed,1))_var(--ease-spring),right_calc(360ms*var(--kf-speed,1))_var(--ease-spring),bottom_calc(360ms*var(--kf-speed,1))_var(--ease-spring),left_calc(360ms*var(--kf-speed,1))_var(--ease-spring),opacity_calc(200ms*var(--kf-speed,1))_var(--ease-house),scale_calc(200ms*var(--kf-speed,1))_var(--ease-house)]",
        "data-kf-idle:before:scale-[calc(1-0.08*var(--kf-flourish,1))] data-kf-idle:before:opacity-0 not-has-[[data-kf-toolbar-hl]]:before:opacity-0",
        "motion-reduce:before:[transition:none]!"
      ),
      className
    )}
    onPointerOver={(event) => {
      onPointerOver?.(event);
      hovering.current = true;
      const item = itemFrom(event.currentTarget, event.target);
      if (item) mark(event.currentTarget, item);
    }}
    onPointerLeave={(event) => {
      onPointerLeave?.(event);
      hovering.current = false;
      const root = event.currentTarget;
      mark(root, itemFrom(root, root.querySelector(":focus-visible")));
    }}
    onFocus={(event) => {
      onFocus?.(event);
      const target = event.target;
      if (target.matches(":focus-visible")) mark(event.currentTarget, itemFrom(event.currentTarget, target));
    }}
    onBlur={(event) => {
      onBlur?.(event);
      const root = event.currentTarget;
      if (!hovering.current && !root.contains(event.relatedTarget)) mark(root, null);
    }}
    onClick={(event) => {
      onClick?.(event);
      const item = itemFrom(event.currentTarget, event.target);
      if (item) mark(event.currentTarget, item);
    }}
    {...props}
  />;
}
function ToolbarButton({ className, ...props }) {
  return <ToolbarButtonPart className={withClass(press, className)} {...props} />;
}
function ToolbarLink({ className, ...props }) {
  return <ToolbarLinkPart className={withClass(press, className)} {...props} />;
}
function ToolbarToggle({ className, ...props }) {
  return <TogglePart className={withClass(press, className)} {...props} />;
}
function ToolbarToggleGroup({
  className,
  ...props
}) {
  return <ToggleGroupPart className={className} {...props} />;
}
export {
  Toolbar,
  ToolbarButton,
  ToolbarLink,
  ToolbarToggle,
  ToolbarToggleGroup
};
