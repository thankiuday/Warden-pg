import { definePrimitive } from "@ui-sdk/core";
import { bindAgentContent } from "@/components/keyframery/core/agent-content-core";
const card = definePrimitive({
  name: "card",
  options: { interactive: "boolean", spotlight: "boolean" },
  state: (options) => ({
    content: "",
    interactive: options.interactive ?? false,
    spotlight: options.spotlight ?? false,
    hovered: false,
    pressed: false,
    x: void 0,
    y: void 0
  }),
  sync: (options) => ({ interactive: options.interactive ?? false, spotlight: options.spotlight ?? false }),
  controlled: ["interactive", "content"],
  live: ["x", "y"],
  api: (context) => {
    const { store } = context;
    const tracks = () => store.get().interactive || store.get().spotlight;
    context.onOptions((options) => {
      if (options.interactive || options.spotlight) return;
      if (store.get().hovered || store.get().pressed) store.set({ hovered: false, pressed: false });
    });
    return {
      /** The pointer came over the card, or left it. Leaving lets go of a press too. */
      hover(hovered) {
        if (!tracks()) return;
        if (hovered !== store.get().hovered || !hovered && store.get().pressed)
          store.set(hovered ? { hovered } : { hovered, pressed: false });
      },
      /** The card is held down, or let go. */
      press(pressed) {
        if (!store.get().interactive && pressed) return;
        if (pressed !== store.get().pressed) store.set({ pressed });
      },
      /** Where the pointer is, in px from the card's top left corner. */
      point(x, y) {
        if (store.get().spotlight) store.set({ x, y });
      }
    };
  },
  slots: (slot) => ({
    root: slot({
      state: (state) => ({
        interactive: state.interactive,
        spotlight: state.spotlight,
        hovered: state.hovered,
        pressed: state.pressed
      }),
      attrs: (state) => ({
        "data-interactive": state.interactive ? "" : void 0,
        "data-spotlight": state.spotlight ? "" : void 0,
        "data-hovered": state.hovered ? "" : void 0,
        "data-pressed": state.pressed ? "" : void 0
      }),
      on: {
        pointerenter: (_event, { api }) => api.hover(true),
        pointerleave: (_event, { api }) => api.hover(false),
        pointermove: (event, { api, el }) => {
          const pointer = event;
          const box = el?.getBoundingClientRect();
          if (!box) return;
          api.point(pointer.clientX - box.left, pointer.clientY - box.top);
        },
        pointerdown: (event, { api }) => {
          if (event.button === 0) api.press(true);
        },
        pointerup: (_event, { api }) => api.press(false),
        pointercancel: (_event, { api }) => api.press(false),
        /* A card someone made focusable and pressable sinks while Space or Enter is held on it. */
        keydown: (event, { api, el }) => {
          const key = event.key;
          if (event.target === el && (key === " " || key === "Enter") && !event.repeat) api.press(true);
        },
        keyup: (event, { api, el }) => {
          const key = event.key;
          if (event.target === el && (key === " " || key === "Enter")) api.press(false);
        },
        blur: (_event, { api }) => api.press(false)
      },
      /* The light's position changes on every pointer move, so it goes straight to the element as
         two CSS variables instead of rendering the card again. */
      bind: (el, part) => {
        let last = { x: void 0, y: void 0 };
        const write = () => {
          const { x, y } = part.store.get();
          if (x === last.x && y === last.y) return;
          last = { x, y };
          if (x === void 0 || y === void 0) {
            el.style.removeProperty("--kf-x");
            el.style.removeProperty("--kf-y");
          } else {
            el.style.setProperty("--kf-x", `${x}px`);
            el.style.setProperty("--kf-y", `${y}px`);
          }
        };
        write();
        const unsubscribe = part.store.subscribe(write);
        const stopContent = bindAgentContent(el, (content) => part.store.set({ content }));
        return () => {
          unsubscribe();
          stopContent();
        };
      }
    }),
    header: slot({}),
    title: slot({}),
    description: slot({}),
    action: slot({}),
    content: slot({}),
    footer: slot({})
  }),
  /* Expose the card's content and interaction mode; its controls own their actions. */
  agent: { actions: [] }
});
export {
  card
};
