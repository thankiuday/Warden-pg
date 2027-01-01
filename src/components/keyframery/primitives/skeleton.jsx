"use client";
import { createParts } from "@ui-sdk/react/primitive";
import { skeleton, skeletonSwap } from "@/components/keyframery/core/skeleton-core";
import { cn } from "@/lib/utils";
const keyframes = "@keyframes kf-shimmer{0%{translate:-100% 0}62%,100%{translate:100% 0}}";
function withClass(ours, theirs) {
  return typeof theirs === "function" ? (state) => cn(ours, theirs(state)) : cn(ours, theirs);
}
const { Root: SkeletonRoot } = createParts(skeleton, { root: "div" });
const swap = createParts(skeletonSwap, { root: "div", fallback: "div", content: "div" });
function Skeleton({ className, ...props }) {
  return <>
      <style href="kf-skeleton" precedence="default">
        {keyframes}
      </style>
      <SkeletonRoot
    className={withClass(
      cn(
        "relative isolate overflow-hidden",
        "data-shimmer:after:absolute data-shimmer:after:inset-0 data-shimmer:after:bg-[linear-gradient(90deg,transparent,var(--kf-shimmer,color-mix(in_oklch,currentColor_7%,transparent))_50%,transparent)]",
        "data-shimmer:after:-translate-x-full data-shimmer:after:animate-[kf-shimmer_calc(1800ms*var(--kf-speed,1))_var(--ease-house)_infinite]",
        "motion-reduce:after:hidden motion-reduce:after:animate-none!"
      ),
      className
    )}
    {...props}
  />
    </>;
}
function SkeletonSwap({
  loading,
  fallback,
  className,
  contentClassName,
  children,
  ...props
}) {
  return <swap.Root loading={loading} className={withClass("grid", className)} {...props}>
      <swap.Fallback
    className={cn(
      "[grid-area:1/1] transition-[opacity,filter] duration-[calc(240ms*var(--kf-speed,1))] ease-house motion-reduce:transition-none!",
      "not-data-loading:pointer-events-none not-data-loading:opacity-0 not-data-loading:blur-[calc(2px*var(--kf-flourish,1))] not-data-loading:[&_[data-slot=skeleton]]:after:[animation-play-state:paused]"
    )}
  >
        {fallback}
      </swap.Fallback>
      <swap.Content
    className={cn(
      "[grid-area:1/1]",
      "*:transition-[opacity,translate,filter] *:duration-[calc(560ms*var(--kf-speed,1))] *:ease-spring",
      "*:starting:translate-y-[calc(0.75rem*var(--kf-flourish,1))] *:starting:opacity-0 *:starting:blur-[calc(6px*var(--kf-flourish,1))]",
      "*:[transition-delay:calc(calc(90ms*var(--kf-speed,1))+(min(sibling-index(),10)-1)*calc(60ms*var(--kf-speed,1))*var(--kf-flourish,1))]",
      "data-loading:*:translate-y-[calc(0.75rem*var(--kf-flourish,1))] data-loading:*:opacity-0 data-loading:*:blur-[calc(6px*var(--kf-flourish,1))] data-loading:*:duration-[calc(160ms*var(--kf-speed,1))] data-loading:*:ease-house data-loading:*:[transition-delay:0ms]",
      "motion-reduce:*:transition-none",
      contentClassName
    )}
  >
        {children}
      </swap.Content>
    </swap.Root>;
}
export {
  Skeleton,
  SkeletonSwap
};
