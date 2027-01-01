import { definePrimitive } from "@ui-sdk/core";
const spinner = definePrimitive({
  name: "spinner",
  options: { label: "string", variant: "string" },
  state: (options) => ({ label: options.label ?? "Loading", variant: options.variant ?? "ring" }),
  sync: (options) => ({ label: options.label ?? "Loading", variant: options.variant ?? "ring" }),
  controlled: ["label"],
  api: () => ({}),
  slots: (slot) => ({
    root: slot({
      role: "status",
      state: (state) => ({ label: state.label, variant: state.variant }),
      attrs: (state) => ({ "aria-label": state.label, "data-variant": state.variant })
    })
  }),
  /* Agents read the loading status; the spinner itself has no actions. */
  agent: { actions: [] }
});
export {
  spinner
};
