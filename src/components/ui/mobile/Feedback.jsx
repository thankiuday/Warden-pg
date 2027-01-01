"use client";

import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/keyframery/skeleton";
import { cn } from "@/lib/utils";
import { triggerHaptic } from "./Controls.jsx";

/**
 * Lightweight zero-dependency touch pull-to-refresh wrapper for mobile PWAs.
 * Only engages when the window/scroll container is at the very top (`scrollY === 0`).
 */
export function PullToRefresh({ onRefresh, children, disabled = false, className = "" }) {
  const [pullPx, setPullPx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef(null);
  const activeRef = useRef(false);

  const THRESHOLD = 68;

  const handleTouchStart = (e) => {
    if (disabled || refreshing) return;
    if (typeof window !== "undefined" && window.scrollY > 2) return;
    startYRef.current = e.touches?.[0]?.clientY ?? null;
    activeRef.current = startYRef.current !== null;
  };

  const handleTouchMove = (e) => {
    if (!activeRef.current || startYRef.current === null || refreshing) return;
    if (typeof window !== "undefined" && window.scrollY > 2) {
      activeRef.current = false;
      setPullPx(0);
      return;
    }
    const y = e.touches?.[0]?.clientY ?? 0;
    const diff = y - startYRef.current;
    if (diff > 0) {
      const damped = Math.min(96, Math.round(diff * 0.45));
      setPullPx(damped);
    } else {
      setPullPx(0);
    }
  };

  const handleTouchEnd = async () => {
    if (!activeRef.current) return;
    activeRef.current = false;
    startYRef.current = null;

    if (pullPx >= THRESHOLD && onRefresh) {
      triggerHaptic(10);
      setRefreshing(true);
      setPullPx(52);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        setPullPx(0);
      }
    } else {
      setPullPx(0);
    }
  };

  const progress = Math.min(1, pullPx / THRESHOLD);

  return (
    <div
      className={cn("relative min-w-0", className)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {(pullPx > 8 || refreshing) && (
        <div
          aria-hidden={!refreshing}
          className="pointer-events-none flex items-center justify-center overflow-hidden transition-all duration-150"
          style={{ height: `${pullPx}px` }}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface shadow-card">
            <RefreshCw
              className={cn(
                "h-4 w-4 text-primary transition-transform",
                refreshing && "animate-spin"
              )}
              style={
                !refreshing
                  ? { transform: `rotate(${Math.round(progress * 270)}deg)`, opacity: Math.max(0.4, progress) }
                  : undefined
              }
            />
          </div>
        </div>
      )}
      {children}
    </div>
  );
}

/* Route-accurate loading skeletons replacing generic spinner boxes */

export function HomeSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-44 w-full rounded-3xl" />
      <div className="grid grid-cols-4 gap-2.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col items-center gap-2">
            <Skeleton className="h-12 w-12 rounded-2xl" />
            <Skeleton className="h-2.5 w-10 rounded" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface p-3.5 space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-2/3 rounded" />
              <Skeleton className="h-2.5 w-1/2 rounded" />
            </div>
            <Skeleton className="h-5 w-14 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function FeedSkeleton({ rows = 5, withChips = true }) {
  return (
    <div className="space-y-3.5">
      {withChips && (
        <div className="flex gap-2 overflow-hidden">
          {[68, 86, 74, 62].map((w, i) => (
            <Skeleton key={i} className="h-9 shrink-0 rounded-full" style={{ width: `${w}px` }} />
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-border/70">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 p-3.5">
            <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-3/5 rounded" />
              <Skeleton className="h-2.5 w-2/5 rounded" />
            </div>
            <Skeleton className="h-4 w-16 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function GridMapSkeleton() {
  return (
    <div className="space-y-3.5">
      <Skeleton className="h-11 w-full rounded-xl" />
      <div className="flex gap-2 overflow-hidden">
        {[60, 72, 72, 68].map((w, i) => (
          <Skeleton key={i} className="h-9 shrink-0 rounded-full" style={{ width: `${w}px` }} />
        ))}
      </div>
      {[0, 1].map((card) => (
        <div key={card} className="rounded-2xl border border-border bg-surface p-4 space-y-3">
          <div className="flex justify-between">
            <Skeleton className="h-4 w-28 rounded" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((b) => (
              <Skeleton key={b} className="h-14 rounded-xl" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function PassbookSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-32 w-full rounded-3xl" />
      <FeedSkeleton rows={5} withChips />
    </div>
  );
}
