"use client";
import {
  MeterIndicator as MeterIndicatorPart,
  MeterTrack as MeterTrackPart,
  MeterValue as MeterValuePart
} from "@ui-sdk/react/meter";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
export * from "@ui-sdk/react/meter";
function Roll({ text, className }) {
  const chars = text.split("");
  return <>
    <span className="sr-only">{text}</span>
    <span data-slot="roll" aria-hidden className={cn("inline-flex h-[1lh] overflow-hidden whitespace-pre tabular-nums", className)}>
      {chars.map((c, i) => {
    const key = chars.length - i;
    return /\d/.test(c) ? <span
      key={key}
      style={{ "--d": Number(c) }}
      className="flex flex-col transition-[translate] duration-[calc(500ms*var(--kf-speed,1)*var(--kf-flourish,1))] ease-spring [translate:0_calc(var(--d)*-1lh)] motion-reduce:transition-none!"
    >
            {Array.from({ length: 10 }, (_, d) => <span key={d} className="h-[1lh]">
                {d}
              </span>)}
          </span> : <span key={key}>{c}</span>;
  })}
    </span>
    </>;
}
function MeterValue({ children, ...props }) {
  return <MeterValuePart {...props}>{children ?? ((state) => <Roll text={state.text} />)}</MeterValuePart>;
}
function MeterTrack({ className, ...props }) {
  return <MeterTrackPart className={withClass("overflow-hidden", className)} {...props} />;
}
function MeterIndicator({ className, ...props }) {
  return <MeterIndicatorPart
    className={withClass("block h-full [transition:width_calc(700ms*var(--kf-speed,1))_var(--ease-spring),background-color_calc(300ms*var(--kf-speed,1))_var(--ease-house)] motion-reduce:transition-none!", className)}
    {...props}
  />;
}
export {
  MeterIndicator,
  MeterTrack,
  MeterValue,
  Roll
};
