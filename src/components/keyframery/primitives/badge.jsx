"use client";
import { createParts, usePart, usePrimitive } from "@ui-sdk/react/primitive";
import { badge, roll } from "@/components/keyframery/core/badge-core";
import { cn } from "@/lib/utils";
const keyframes = "@keyframes kf-badge-in{from{opacity:0;scale:.6}}@keyframes kf-badge-in-b{from{opacity:0;scale:.6}}@keyframes kf-badge-ping{from{opacity:.55;scale:1}to{opacity:0;scale:3.4}}@keyframes kf-badge-ping-b{from{opacity:.55;scale:1}to{opacity:0;scale:3.4}}";
function withClass(ours, theirs) {
  return typeof theirs === "function" ? (state) => cn(ours, theirs(state)) : cn(ours, theirs);
}
const { Root: RollRoot, Digit: RollDigit } = createParts(roll, { root: "span", digit: "span" });
function Roll({ text, className }) {
  return <RollRoot
    text={text}
    className={cn(
      "inline-flex h-[1lh] overflow-hidden whitespace-pre tabular-nums [mask-image:linear-gradient(transparent,black_18%,black_82%,transparent)]",
      className
    )}
  >
      {(state) => state.places.map((place) => <RollDigit
    key={place}
    value={place}
    className={(digit) => digit.digit === void 0 ? void 0 : "flex flex-col transition-[translate] duration-[calc(520ms*var(--kf-speed,1)*var(--kf-flourish,1))] ease-spring [translate:0_calc(var(--d)*-1lh)] starting:[translate:0_1lh] motion-reduce:transition-none!"}
  >
            {(digit) => digit.digit === void 0 ? digit.char : Array.from({ length: 10 }, (_, d) => <span key={d} className="h-[1lh]">
                      {d}
                    </span>)}
          </RollDigit>)}
    </RollRoot>;
}
function BadgeDot({ className, ...props }) {
  return usePart(
    badge,
    "dot",
    {},
    {
      ...props,
      className: withClass(
        cn(
          "relative inline-block size-1.5 shrink-0",
          "before:absolute before:inset-0 before:rounded-full before:bg-current",
          "after:absolute after:inset-0 after:rounded-full after:bg-current after:opacity-0",
          "data-[pulse=odd]:before:animate-[kf-badge-in_calc(420ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-pop)_backwards]",
          "data-[pulse=even]:before:animate-[kf-badge-in-b_calc(420ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-pop)_backwards]",
          "data-[pulse=odd]:after:animate-[kf-badge-ping_calc(800ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-house)]",
          "data-[pulse=even]:after:animate-[kf-badge-ping-b_calc(800ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-house)]",
          "motion-reduce:before:animate-none! motion-reduce:after:animate-none!"
        ),
        className
      )
    },
    "span"
  );
}
function textOf(node) {
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}
function Badge({
  className,
  count,
  max,
  dot,
  children,
  ...props
}) {
  const handle = usePrimitive(badge, { count, max, dot, text: textOf(children) });
  return <>
      <style href="kf-badge" precedence="default">
        {keyframes}
      </style>
      {usePart(
    handle,
    "root",
    {},
    {
      ...props,
      className: withClass(
        "animate-[kf-badge-in_calc(380ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-pop)_backwards] motion-reduce:animate-none!",
        className
      ),
      children: (state) => <>
              {state.dot && <BadgeDot />}
              {state.count !== void 0 && <>
                  <Roll text={state.countText} />
                  <span className="sr-only">{state.countText}</span>
                </>}
              {typeof children === "function" ? children(state) : children}
            </>
    },
    "span"
  )}
    </>;
}
export {
  Badge,
  BadgeDot,
  Roll
};
