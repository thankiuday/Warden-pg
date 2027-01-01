"use client";
import { createLocalStorage, createPreference } from "@ui-sdk/core";
import { Preferences } from "@ui-sdk/react/preferences";
export * from "@ui-sdk/react/preferences";
const motionStyles = ["subtle", "calm", "springy", "snappy", "playful"];
function createMotionStyle({
  global = true,
  storageKey = "kf-motion-style"
} = {}) {
  return createPreference({
    values: motionStyles,
    defaultValue: "subtle",
    attribute: "data-motion",
    global,
    storage: storageKey ? createLocalStorage(storageKey) : void 0
  });
}
const motionStyle = createMotionStyle();
function MotionStyle({
  preference = motionStyle,
  ...props
}) {
  return <Preferences preferences={[preference]} {...props} />;
}
export {
  MotionStyle,
  createMotionStyle,
  motionStyle,
  motionStyles
};
