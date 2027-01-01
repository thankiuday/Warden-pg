"use client";
export * from "@/components/keyframery/primitives/motion-style";
import { MotionStyleSwitcher as MotionStyleSwitcherPart } from "@/components/keyframery/preferences";
import {
  createMotionStyle,
  MotionStyle,
  motionStyle,
  motionStyles
} from "@/components/keyframery/preferences";
function MotionStyleSwitcher({ style, ...props }) {
  const theme = {
    "--preferences-track": "var(--motion-style-track,var(--muted))",
    "--preferences-key": "var(--motion-style-key,var(--kf-preferences-key))",
    "--preferences-ink": "var(--motion-style-ink,var(--muted-foreground))",
    "--preferences-selected-ink": "var(--motion-style-selected-ink,var(--foreground))",
    "--preferences-height": "var(--motion-style-height,2rem)",
    "--preferences-radius": "var(--motion-style-radius,12px)",
    "--preferences-key-radius": "var(--motion-style-key-radius,9px)",
    "--preferences-gap": "var(--motion-style-gap,0.125rem)"
  };
  return <MotionStyleSwitcherPart {...props} style={typeof style === "function" ? (state) => ({ ...theme, ...style(state) }) : { ...theme, ...style }} />;
}
export {
  MotionStyle,
  MotionStyleSwitcher,
  createMotionStyle,
  motionStyle,
  motionStyles
};
