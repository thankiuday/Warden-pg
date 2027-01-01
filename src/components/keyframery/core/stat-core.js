import { definePrimitive } from "@ui-sdk/core";
const groupFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const defaultFormatValue = (value) => groupFormat.format(value);
const defaultFormatDelta = (delta) => {
  const value = Math.abs(delta) * 100;
  return `${value < 10 ? (Math.round(value * 10) / 10).toFixed(1) : Math.round(value)}%`;
};
function stateOf(options) {
  const value = typeof options.value === "number" && Number.isFinite(options.value) ? options.value : null;
  const delta = typeof options.delta === "number" && Number.isFinite(options.delta) ? options.delta : null;
  const threshold = options.flatThreshold ?? 5e-4;
  const downIsGood = options.downIsGood ?? false;
  const trend = delta === null || Math.abs(delta) <= threshold ? "flat" : delta > 0 ? "up" : "down";
  const tone = trend === "flat" ? "neutral" : trend === "up" !== downIsGood ? "positive" : "negative";
  const format = options.formatValue ?? defaultFormatValue;
  return {
    label: options.label ?? "",
    value,
    valueText: value === null ? "\u2014" : format(value),
    delta,
    deltaText: delta === null ? "" : (options.formatDelta ?? defaultFormatDelta)(delta),
    trend,
    tone,
    loading: options.loading ?? false,
    downIsGood
  };
}
function deltaWords(state) {
  if (state.delta === null) return "";
  return state.trend === "flat" ? "no change" : `${state.trend} ${state.deltaText}`;
}
const stat = definePrimitive({
  name: "stat",
  options: {
    label: "string",
    value: "value",
    formatValue: "value",
    delta: "value",
    formatDelta: "value",
    downIsGood: "boolean",
    flatThreshold: "number",
    loading: "boolean"
  },
  /* Read-only: an agent reads the label, the value, the delta and its news, and sets nothing. */
  controlled: ["label", "value", "valueText", "delta", "deltaText", "trend", "tone", "loading"],
  state: (options) => stateOf(options),
  sync: (options) => stateOf(options),
  api: () => ({}),
  slots: (slot) => ({
    /* A group named by its label. While loading it is busy. */
    root: slot({
      role: "group",
      state: (state) => ({ label: state.label, trend: state.trend, tone: state.tone, loading: state.loading }),
      attrs: (state) => ({
        "aria-label": state.label || void 0,
        "aria-busy": state.loading ? "true" : void 0,
        "data-trend": state.trend,
        "data-tone": state.tone,
        "data-loading": state.loading ? "" : void 0
      })
    }),
    /* The label. With no children it shows `label`. */
    label: slot({
      state: (state) => ({ label: state.label }),
      attrs: (state) => ({ "data-loading": state.loading ? "" : void 0 })
    }),
    /* The number. With no children it shows the formatted value. */
    value: slot({
      state: (state) => ({ text: state.valueText, value: state.value }),
      attrs: (state) => ({ "data-loading": state.loading ? "" : void 0 })
    }),
    /* The change, with its direction and whether it is good news. */
    delta: slot({
      present: (state) => state.delta !== null || state.loading,
      state: (state) => ({ text: state.deltaText, words: deltaWords(state), trend: state.trend, tone: state.tone }),
      attrs: (state) => ({
        "data-trend": state.trend,
        "data-tone": state.tone,
        "data-loading": state.loading ? "" : void 0
      })
    }),
    /* What the delta compares against, like "vs last 30 days". */
    comparison: slot({
      attrs: (state) => ({ "data-loading": state.loading ? "" : void 0 })
    }),
    /* A small icon for the number. Decorative. */
    icon: slot({
      attrs: (state) => ({ "aria-hidden": "true", "data-loading": state.loading ? "" : void 0 })
    }),
    /* Holds a sparkline (or any small chart) under the number. */
    chart: slot({
      state: (state) => ({ trend: state.trend, tone: state.tone }),
      attrs: (state) => ({ "data-tone": state.tone, "data-loading": state.loading ? "" : void 0 })
    })
  }),
  agent: { actions: [] }
});
const statGroup = definePrimitive({
  name: "stat-group",
  state: () => ({}),
  api: () => ({}),
  slots: (slot) => ({
    /* A group of stats. Name it with `aria-label`, like "Store, last 30 days". */
    root: slot({ role: "group" }),
    /* The grid the stats sit in. */
    grid: slot({})
  }),
  agent: { actions: [] }
});
export {
  defaultFormatDelta,
  deltaWords,
  stat,
  statGroup
};
