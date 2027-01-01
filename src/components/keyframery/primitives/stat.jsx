"use client";
import { createParts, usePart, usePrimitive } from "@ui-sdk/react/primitive";
import { stat, statGroup } from "@/components/keyframery/core/stat-core";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function Roll({ text, className }) {
  const chars = text.split("");
  return <>
      <span className="sr-only">{text}</span>
      <span data-roll="" aria-hidden className={cn("inline-flex h-[1lh] overflow-hidden whitespace-pre tabular-nums", className)}>
        {chars.map((c, i) => {
    const key = chars.length - i;
    return /\d/.test(c) ? <span
      key={key}
      style={{ "--d": Number(c), "--k": key }}
      className="flex flex-col transition-[translate] duration-[calc(560ms*var(--kf-speed,1)*var(--kf-flourish,1))] ease-spring [transition-delay:calc(min(var(--k),8)*calc(18ms*var(--kf-speed,1))*var(--kf-flourish,1))] [translate:0_calc(var(--d)*-1lh)] motion-reduce:transition-none!"
    >
              {Array.from({ length: 10 }, (_, d) => <span key={d} className="h-[1lh]">
                  {d}
                </span>)}
            </span> : <span key={key}>{c}</span>;
  })}
      </span>
    </>;
}
const keyframes = "@keyframes kf-stat-part{from{opacity:0;translate:0 10px;filter:blur(5px)}}";
const partMotion = cn(
  "animate-[kf-stat-part_calc(560ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)_backwards] motion-reduce:animate-none",
  "[animation-delay:calc((calc(40ms*var(--kf-speed,1))+(min(sibling-index(),8)-1)*calc(60ms*var(--kf-speed,1)))*var(--kf-flourish,1))]",
  "transition-[color,background-color,opacity,filter] duration-[calc(420ms*var(--kf-speed,1))] ease-house",
  "[transition-delay:calc((min(sibling-index(),8)-1)*calc(50ms*var(--kf-speed,1))*var(--kf-flourish,1))] data-loading:[transition-delay:0ms]",
  "motion-reduce:transition-none"
);
function Stat({ label, value, formatValue, delta, formatDelta, downIsGood, flatThreshold, loading, className, children, ...props }) {
  const handle = usePrimitive(stat, { label, value, formatValue, delta, formatDelta, downIsGood, flatThreshold, loading });
  return <>
      <style href="kf-stat" precedence="default">
        {keyframes}
      </style>
      {usePart(
    handle,
    "root",
    {},
    {
      ...props,
      className: withClass("group/stat relative min-w-0", className),
      children: children ?? <>
              <StatLabel />
              <StatValue />
              <StatDelta />
            </>
    },
    "div"
  )}
    </>;
}
function StatLabel({ className, children, ...props }) {
  return usePart(stat, "label", {}, { ...props, className: withClass(partMotion, className), children: children ?? ((state) => state.label) }, "div");
}
function StatValue({ className, children, ...props }) {
  return usePart(stat, "value", {}, { ...props, className: withClass(partMotion, className), children: children ?? ((state) => <Roll text={state.text} />) }, "div");
}
function StatDelta({ className, children, ...props }) {
  return usePart(
    stat,
    "delta",
    {},
    {
      ...props,
      className: withClass(partMotion, className),
      children: children ?? ((state) => <>
            <span className="sr-only">{state.words}</span>
            <span aria-hidden>{state.trend === "up" ? "+" : state.trend === "down" ? "\u2212" : ""}</span>
            <span aria-hidden>
              <Roll text={state.text} />
            </span>
          </>)
    },
    "div"
  );
}
function StatComparison({ className, ...props }) {
  return usePart(stat, "comparison", {}, { ...props, className: withClass(partMotion, className) }, "div");
}
function StatIcon({ className, ...props }) {
  return usePart(stat, "icon", {}, { ...props, className: withClass(partMotion, className) }, "div");
}
function StatChart({ className, ...props }) {
  return usePart(stat, "chart", {}, { ...props, className: withClass(partMotion, className) }, "div");
}
const group = createParts(statGroup, { root: "div", grid: "div" });
function StatGroup({ className, children, gridClassName, ...props }) {
  return <group.Root className={withClass("relative min-w-0", className)} {...props}>
      <group.Grid className={cn("grid", gridClassName)}>{children}</group.Grid>
    </group.Root>;
}
import { defaultFormatDelta } from "@/components/keyframery/core/stat-core";
export {
  Roll,
  Stat,
  StatChart,
  StatComparison,
  StatDelta,
  StatGroup,
  StatIcon,
  StatLabel,
  StatValue,
  defaultFormatDelta
};
