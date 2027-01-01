"use client";
export * from "@/components/keyframery/primitives/skeleton";
import { Skeleton as SkeletonPrimitive, SkeletonSwap as SkeletonSwapPrimitive } from "@/components/keyframery/primitives/skeleton";
import { Speed } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
const look = cn(
  "rounded-[var(--skeleton-radius,8px)] bg-[var(--skeleton-face,color-mix(in_oklab,var(--foreground)_7%,transparent))] dark:bg-[var(--skeleton-face,color-mix(in_oklab,var(--foreground)_8%,transparent))]",
  "[--kf-shimmer:var(--skeleton-sweep,color-mix(in_oklch,var(--background)_80%,transparent))] dark:[--kf-shimmer:var(--skeleton-sweep,color-mix(in_oklch,var(--foreground)_10%,transparent))]"
);
function Skeleton({ speed, className, ...props }) {
  return <Speed speed={speed}>
      <SkeletonPrimitive
    className={typeof className === "function" ? (state) => cn(look, className(state)) : cn(look, className)}
    {...props}
  />
    </Speed>;
}
const SkeletonSwap = SkeletonSwapPrimitive;
export {
  Skeleton,
  SkeletonSwap
};
