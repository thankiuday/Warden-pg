"use client";
export * from "@/components/keyframery/primitives/preferences";
import {
  motionStyle,
  Preferences,
  usePreference
} from "@/components/keyframery/primitives/preferences";
import { cn } from "@/lib/utils";
import { SegmentedControl, SegmentedControlItem } from "@/components/keyframery/segmented-control";
const words = (value) => value.replace(/[-_]+/g, " ").replace(/^./, (first) => first.toUpperCase());
function PreferenceSwitcher({
  preference,
  labels,
  className,
  style,
  ...props
}) {
  const { value } = usePreference(preference);
  const theme = {
    "--segmented-control-track": "var(--preferences-track,var(--muted))",
    "--segmented-control-key": "var(--preferences-key,var(--kf-preferences-key))",
    "--segmented-control-ink": "var(--preferences-ink,var(--muted-foreground))",
    "--segmented-control-selected-ink": "var(--preferences-selected-ink,var(--foreground))",
    "--segmented-control-height": "var(--preferences-height,2rem)",
    "--segmented-control-radius": "var(--preferences-radius,12px)",
    "--segmented-control-key-radius": "var(--preferences-key-radius,9px)",
    "--segmented-control-gap": "var(--preferences-gap,0.125rem)"
  };
  const appearance = "[--kf-preferences-key:var(--background)] dark:[--kf-preferences-key:var(--accent)]";
  const control = <SegmentedControl
    value={value}
    onValueChange={(next, details) => {
      if (next) preference.set(next, { reason: "press", event: details.event });
    }}
    {...props}
    className={typeof className === "function" ? (state) => cn(appearance, className(state)) : cn(appearance, className)}
    style={typeof style === "function" ? (state) => ({ ...theme, ...style(state) }) : { ...theme, ...style }}
  >
      {preference.values.map((option) => <SegmentedControlItem key={option} value={option}>
          {labels?.[option] ?? words(option)}
        </SegmentedControlItem>)}
    </SegmentedControl>;
  return preference.global ? <Preferences preferences={[preference]}>{control}</Preferences> : control;
}
const motionLabels = {
  subtle: "Subtle",
  calm: "Calm",
  springy: "Springy",
  snappy: "Snappy",
  playful: "Playful"
};
function MotionStyleSwitcher({
  preference = motionStyle,
  "aria-label": ariaLabel = "Motion style",
  ...props
}) {
  return <PreferenceSwitcher preference={preference} labels={motionLabels} aria-label={ariaLabel} {...props} />;
}
import {
  createMotionStyle,
  MotionStyle,
  motionStyle as motionStyle2,
  motionStyles,
  Preferences as Preferences2,
  usePreference as usePreference2
} from "@/components/keyframery/primitives/preferences";
export {
  MotionStyle,
  MotionStyleSwitcher,
  PreferenceSwitcher,
  Preferences2 as Preferences,
  createMotionStyle,
  motionStyle2 as motionStyle,
  motionStyles,
  usePreference2 as usePreference
};
