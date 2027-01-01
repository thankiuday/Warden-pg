"use client";
import {
  Command as CommandPart,
  CommandGroupLabel as CommandGroupLabelPart,
  CommandItem as CommandItemPart,
  CommandList as CommandListPart
} from "@ui-sdk/react/command";
import * as React from "react";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/command";
const listMark = /* @__PURE__ */ Symbol.for("keyframery.command-list");
function hasList(node) {
  return React.Children.toArray(node).some(
    (child) => React.isValidElement(child) && (child.type === CommandListPart || typeof child.type !== "string" && listMark in child.type || hasList(child.props.children))
  );
}
function Command({ children, ...props }) {
  const placed = props.items !== void 0 && typeof children !== "function" && hasList(children);
  return <CommandPart {...props}>{placed ? () => children : children}</CommandPart>;
}
const arrive = cn(
  "transition-[opacity,translate,filter] duration-[calc(460ms*var(--kf-speed,1)*var(--kf-flourish,1))] ease-spring [transition-delay:calc((min(sibling-index(),10)-1)*calc(32ms*var(--kf-speed,1))*var(--kf-flourish,1))]",
  "starting:translate-x-[calc(1.5rem*var(--kf-flourish,1))] starting:opacity-0 starting:blur-[calc(6px*var(--kf-flourish,1))]",
  "motion-reduce:transition-none!"
);
function CommandList({ className, ...props }) {
  return <CommandListPart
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
function CommandItem({ className, ...props }) {
  return <CommandItemPart className={withClass(
    cn(
      arrive,
      "data-highlighted:[anchor-name:--kf-hl]"
    ),
    className
  )} {...props} />;
}
function CommandGroupLabel({ className, ...props }) {
  return <CommandGroupLabelPart className={withClass(arrive, className)} {...props} />;
}
Object.assign(CommandList, { [listMark]: true });
export {
  Command,
  CommandGroupLabel,
  CommandItem,
  CommandList
};
