import { animateIn, animateOut, createChange, definePrimitive } from "@ui-sdk/core";
const alert = definePrimitive({
  name: "alert",
  options: { variant: "string", open: "boolean", defaultOpen: "boolean", onOpenChange: "callback" },
  controlled: ["open"],
  state: (options) => ({
    variant: options.variant ?? "default",
    open: options.open ?? options.defaultOpen ?? true,
    shown: options.open ?? options.defaultOpen ?? true,
    hasTitle: false,
    hasDescription: false
  }),
  sync: (options) => ({
    variant: options.variant ?? "default",
    ...options.open === void 0 ? {} : { open: options.open }
  }),
  api: (context) => {
    const change = createChange(context);
    return {
      /** Dismisses the alert: it plays its exit, then leaves the page. */
      dismiss(event) {
        change("open", false, { reason: "close-press", event });
      },
      /** Shows the alert again after it was dismissed. */
      show() {
        context.store.set({ open: true });
      }
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "alert",
      /* `shown` only turns false once the exit has played, so closing never removes it early,
         whichever way `open` changes (a press, or the app's own state). */
      present: (state) => state.open || state.shown,
      state: (state) => ({ variant: state.variant, open: state.open }),
      attrs: (state, part) => ({
        "data-variant": state.variant,
        "aria-labelledby": state.hasTitle ? `${part.id}-title` : void 0,
        "aria-describedby": state.hasDescription ? `${part.id}-description` : void 0
      }),
      /* Arrive now; leave when `open` turns false, staying present until the exit has played. */
      bind: (el, part) => {
        let stop = animateIn(el);
        if (!part.store.get().shown) part.store.set({ shown: true });
        let open = part.store.get().open;
        const unsubscribe = part.store.subscribe(() => {
          const next = part.store.get().open;
          if (next === open) return;
          open = next;
          stop();
          if (next) {
            stop = animateIn(el);
            return;
          }
          stop = animateOut(el, () => part.store.set({ shown: false }));
        });
        return () => {
          stop();
          unsubscribe();
        };
      }
    }),
    title: slot({
      attrs: (_state, part) => ({ id: `${part.id}-title` }),
      bind: (_el, part) => {
        part.store.set({ hasTitle: true });
        return () => part.store.set({ hasTitle: false });
      }
    }),
    description: slot({
      attrs: (_state, part) => ({ id: `${part.id}-description` }),
      bind: (_el, part) => {
        part.store.set({ hasDescription: true });
        return () => part.store.set({ hasDescription: false });
      }
    }),
    close: slot({
      attrs: () => ({ type: "button" }),
      press: ({ api }, event) => api.dismiss(event)
    })
  }),
  /* An agent reads the alert by its title, and may dismiss it. It drops out once dismissed. */
  agent: { actions: ["dismiss"], shown: (state) => state.open }
});
export {
  alert
};
