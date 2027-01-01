import { css, definePrimitive } from "@ui-sdk/core";
const PRESSABLE = 'button, a[href], [role="button"]';
function itemFrom(root, target) {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node.parentElement !== root) node = node.parentElement;
  if (!node || !node.matches(PRESSABLE)) return null;
  if (node.matches(':disabled, [data-disabled], [aria-disabled="true"]')) return null;
  return node;
}
const boxOf = (el) => ({
  left: el.offsetLeft,
  top: el.offsetTop,
  width: el.offsetWidth,
  height: el.offsetHeight,
  radius: getComputedStyle(el).borderRadius
});
const buttonGroup = definePrimitive({
  name: "button-group",
  options: { orientation: "string" },
  state: (options) => ({
    orientation: options.orientation ?? "horizontal",
    box: null,
    highlighted: false,
    gliding: false
  }),
  sync: (options) => ({ orientation: options.orientation ?? "horizontal" }),
  controlled: ["orientation"],
  api: (context) => {
    const { store } = context;
    let pointerInside = false;
    const highlight = (item) => {
      const now = store.get();
      if (!item) {
        if (now.highlighted) store.set({ highlighted: false });
        return;
      }
      store.set({ box: boxOf(item), gliding: now.highlighted, highlighted: true });
    };
    return {
      /** The pointer moved over the group. */
      pointerOver(event, root) {
        pointerInside = true;
        const item = itemFrom(root, event.target);
        if (item) highlight(item);
      },
      /** The pointer left: the highlight goes back to a keyboard-focused button, or fades. */
      pointerLeave(root) {
        pointerInside = false;
        const focused = root.querySelector(":focus-visible");
        highlight(focused ? itemFrom(root, focused) : null);
      },
      focusIn(event, root) {
        const target = event.target;
        if (!pointerInside && target.matches(":focus-visible")) highlight(itemFrom(root, target));
      },
      focusOut(event, root) {
        if (!pointerInside && !root.contains(event.relatedTarget)) highlight(null);
      }
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      state: (state) => ({ orientation: state.orientation, highlighted: state.highlighted }),
      attrs: (state) => ({
        "data-orientation": state.orientation,
        "data-highlighted": state.highlighted ? "" : void 0,
        "data-gliding": state.highlighted && state.gliding ? "" : void 0,
        style: state.box ? css({
          "--highlight-left": `${state.box.left}px`,
          "--highlight-top": `${state.box.top}px`,
          "--highlight-width": `${state.box.width}px`,
          "--highlight-height": `${state.box.height}px`,
          "--highlight-radius": state.box.radius
        }) : void 0
      }),
      on: {
        pointerover: (event, { el, api }) => el && api.pointerOver(event, el),
        pointerleave: (_event, { el, api }) => el && api.pointerLeave(el),
        focusin: (event, { el, api }) => el && api.focusIn(event, el),
        focusout: (event, { el, api }) => el && api.focusOut(event, el)
      }
    }),
    /* Words or an icon that belong to the group but don't press, like a unit or a label. */
    text: slot({})
  }),
  /* Expose the group's layout context; each button owns its actions. */
  agent: { actions: [] }
});
export {
  buttonGroup
};
