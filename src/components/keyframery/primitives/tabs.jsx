"use client";
import {
  TabsIndicator as TabsIndicatorPart,
  TabsList as TabsListPart,
  TabsPanel as TabsPanelPart,
  TabsTab as TabsTabPart
} from "@ui-sdk/react/tabs";
import * as React from "react";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/tabs";
function TabsList({ className, ...props }) {
  return <TabsListPart className={withClass("relative isolate", className)} {...props} />;
}
function TabsTab({ className, ...props }) {
  return <TabsTabPart
    className={withClass("transition-[scale] duration-[calc(150ms*var(--kf-speed,1))] ease-spring active:scale-[calc(1-0.04*var(--kf-flourish,1))] motion-reduce:transition-none!", className)}
    {...props}
  />;
}
const stretchProperties = ["la", "lb", "ra", "rb", "ta", "tb", "ba", "bb"].map((n) => `@property --kf-${n}{syntax:"<length>";inherits:true;initial-value:0px}`).join("");
function TabsIndicator({ className, ...props }) {
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setReady(true), 150);
    return () => clearTimeout(timer);
  }, []);
  return <>
      <style href="kf-stretch" precedence="default">
        {stretchProperties}
      </style>
      <TabsIndicatorPart
    data-ready={ready || void 0}
    className={withClass(
      cn(
        "pointer-events-none absolute",
        "[--kf-la:var(--active-tab-left,0px)] [--kf-lb:var(--active-tab-left,0px)] [--kf-ra:var(--active-tab-right,0px)] [--kf-rb:var(--active-tab-right,0px)]",
        "[--kf-ba:var(--active-tab-bottom,0px)] [--kf-bb:var(--active-tab-bottom,0px)] [--kf-ta:var(--active-tab-top,0px)] [--kf-tb:var(--active-tab-top,0px)]",
        "top-[min(var(--kf-ta),var(--kf-tb))] right-[min(var(--kf-ra),var(--kf-rb))] bottom-[min(var(--kf-ba),var(--kf-bb))] left-[min(var(--kf-la),var(--kf-lb))]",
        "motion-reduce:transition-none! data-ready:[transition:--kf-la_calc(260ms*var(--kf-speed,1))_var(--ease-house),--kf-ra_calc(260ms*var(--kf-speed,1))_var(--ease-house),--kf-ta_calc(260ms*var(--kf-speed,1))_var(--ease-house),--kf-ba_calc(260ms*var(--kf-speed,1))_var(--ease-house),--kf-lb_calc((260ms+120ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-house)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1)),--kf-rb_calc((260ms+120ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-house)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1)),--kf-tb_calc((260ms+120ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-house)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1)),--kf-bb_calc((260ms+120ms*var(--kf-flourish,1))*var(--kf-speed,1))_var(--ease-house)_calc(80ms*var(--kf-flourish,1)*var(--kf-speed,1))]",
        "motion-reduce:[transition:none]!"
      ),
      className
    )}
    {...props}
  />
    </>;
}
function TabsPanels({ className, ...props }) {
  return <div data-slot="tabs-panels" className={cn("group/panels grid min-w-0", className)} {...props} />;
}
function TabsPanel({ className, ...props }) {
  return <TabsPanelPart
    className={withClass(
      cn(
        "transition-[opacity,translate,filter] duration-[calc(460ms*var(--kf-speed,1))] ease-spring",
        "data-starting-style:opacity-0 data-starting-style:blur-[calc(6px*var(--kf-flourish,1))]",
        "data-[activation-direction=right]:data-starting-style:translate-x-[calc(2rem*var(--kf-flourish,1))] data-[activation-direction=left]:data-starting-style:-translate-x-[calc(2rem*var(--kf-flourish,1))]",
        "data-[activation-direction=down]:data-starting-style:translate-y-[calc(1.5rem*var(--kf-flourish,1))] data-[activation-direction=up]:data-starting-style:-translate-y-[calc(1.5rem*var(--kf-flourish,1))]",
        "data-ending-style:hidden",
        "group-data-[slot=tabs-panels]/panels:[grid-area:1/1] group-data-[slot=tabs-panels]/panels:data-ending-style:block",
        "data-ending-style:opacity-0 data-ending-style:blur-[calc(6px*var(--kf-flourish,1))] data-ending-style:duration-[calc(200ms*var(--kf-speed,1))] data-ending-style:ease-house",
        "data-[activation-direction=right]:data-ending-style:-translate-x-[calc(1.5rem*var(--kf-flourish,1))] data-[activation-direction=left]:data-ending-style:translate-x-[calc(1.5rem*var(--kf-flourish,1))]",
        "data-[activation-direction=down]:data-ending-style:-translate-y-[calc(1rem*var(--kf-flourish,1))] data-[activation-direction=up]:data-ending-style:translate-y-[calc(1rem*var(--kf-flourish,1))]",
        "motion-reduce:transition-none!"
      ),
      className
    )}
    {...props}
  />;
}
export {
  TabsIndicator,
  TabsList,
  TabsPanel,
  TabsPanels,
  TabsTab
};
