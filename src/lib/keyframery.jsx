"use client";
import * as React from "react";
const presets = { fast: 0.6, normal: 1, slow: 1.4 };
function speedValue(speed) {
  if (speed === void 0) return void 0;
  return typeof speed === "number" ? speed : presets[speed];
}
const SpeedContext = React.createContext(void 0);
function Speed({ speed, children }) {
  const value = speedValue(speed);
  if (value === void 0) return children;
  const style = { display: "contents", "--kf-speed": value };
  return <SpeedContext value={value}>
      <span data-slot="speed" style={style}>
        {children}
      </span>
    </SpeedContext>;
}
function useSpeedStyle(style) {
  return withSpeed(style, React.useContext(SpeedContext));
}
function withSpeed(style, speed) {
  const value = speedValue(speed);
  if (value === void 0) return style;
  if (typeof style === "function")
    return ((state) => ({ "--kf-speed": value, ...style(state) }));
  return { "--kf-speed": value, ...style };
}
function mapChildren(children, wrap) {
  return typeof children === "function" ? (state) => wrap(children(state)) : wrap(children);
}
function KeyframeryProvider({
  speed,
  motion,
  children
}) {
  const value = speedValue(speed);
  React.useLayoutEffect(() => {
    const html = document.documentElement;
    const previousMotion = html.getAttribute("data-motion");
    const previousSpeed = html.style.getPropertyValue("--kf-speed");
    const previousPriority = html.style.getPropertyPriority("--kf-speed");
    if (motion) html.setAttribute("data-motion", motion);
    if (value !== void 0) html.style.setProperty("--kf-speed", String(value));
    return () => {
      if (motion) {
        if (previousMotion === null) html.removeAttribute("data-motion");
        else html.setAttribute("data-motion", previousMotion);
      }
      if (value !== void 0) {
        if (previousSpeed) html.style.setProperty("--kf-speed", previousSpeed, previousPriority);
        else html.style.removeProperty("--kf-speed");
      }
    };
  }, [motion, value]);
  return children;
}
export {
  KeyframeryProvider,
  Speed,
  mapChildren,
  speedValue,
  useSpeedStyle,
  withSpeed
};
