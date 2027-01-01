import { definePrimitive } from "@ui-sdk/core";
const skeleton = definePrimitive({
  name: "skeleton",
  options: { shimmer: "boolean" },
  state: (options) => ({ shimmer: options.shimmer ?? true }),
  sync: (options) => ({ shimmer: options.shimmer ?? true }),
  controlled: ["shimmer"],
  api: () => ({}),
  slots: (slot) => ({
    root: slot({
      state: (state) => ({ shimmer: state.shimmer }),
      attrs: (state) => ({ "aria-hidden": "true", "data-shimmer": state.shimmer ? "" : void 0 })
    })
  }),
  /* The decorative block remains aria-hidden; SkeletonSwap reports loading. */
  agent: { actions: [] }
});
const skeletonSwap = definePrimitive({
  name: "skeleton-swap",
  options: { loading: "boolean" },
  state: (options) => ({ loading: options.loading ?? false }),
  sync: (options) => ({ loading: options.loading ?? false }),
  controlled: ["loading"],
  api: () => ({}),
  slots: (slot) => ({
    /* `aria-busy` tells a screen reader the region is still filling in. */
    root: slot({
      state: (state) => ({ loading: state.loading }),
      attrs: (state) => ({
        "data-loading": state.loading ? "" : void 0,
        "aria-busy": state.loading ? "true" : void 0
      })
    }),
    /* The placeholders: never read out, and out of reach once loading ends. */
    fallback: slot({
      state: (state) => ({ loading: state.loading }),
      attrs: (state) => ({
        "aria-hidden": "true",
        "data-loading": state.loading ? "" : void 0,
        inert: state.loading ? void 0 : ""
      })
    }),
    /* The content: hidden and inert while loading, so nobody tabs into what they cannot see. */
    content: slot({
      state: (state) => ({ loading: state.loading }),
      attrs: (state) => ({
        "aria-hidden": state.loading ? "true" : void 0,
        "data-loading": state.loading ? "" : void 0,
        inert: state.loading ? "" : void 0
      })
    })
  }),
  /* Agents can read the loading state; loaded controls keep their own actions. */
  agent: { actions: [] }
});
export {
  skeleton,
  skeletonSwap
};
