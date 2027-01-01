import { animateIn, announce, definePrimitive, elements, prepareAnnouncements } from "@ui-sdk/core";
import { bindAgentContent } from "@/components/keyframery/core/agent-content-core";
const empty = definePrimitive({
  name: "empty",
  options: { announce: "boolean" },
  state: (_options) => ({ content: "" }),
  controlled: ["content"],
  api: (context) => ({
    /** Plays the entrance, and with `announce` reads the title and description once it is in. */
    arrive(el) {
      const stop = animateIn(el);
      if (!context.options().announce) return stop;
      prepareAnnouncements(el.ownerDocument);
      const timer = setTimeout(() => {
        const text = [...elements(context, "title"), ...elements(context, "description")].map((part) => part.el.textContent?.trim()).filter(Boolean).join(". ");
        if (text) announce(text, { doc: el.ownerDocument });
      }, 150);
      return () => {
        stop();
        clearTimeout(timer);
      };
    }
  }),
  slots: (slot) => ({
    root: slot({
      state: () => ({}),
      bind: (el, part) => {
        const stopEntrance = part.api.arrive(el);
        const stopContent = bindAgentContent(el, (content) => part.store.set({ content }));
        return () => {
          stopEntrance();
          stopContent();
        };
      }
    }),
    header: slot({}),
    media: slot({
      props: { variant: "string" },
      state: (_state, part) => ({ variant: part.props.variant ?? "default" }),
      attrs: (_state, part) => ({ "data-variant": part.props.variant ?? "default", "aria-hidden": "true" })
    }),
    title: slot({}),
    description: slot({}),
    content: slot({})
  }),
  /* Expose the empty state's title and description; its buttons own their actions. */
  agent: { actions: [] }
});
export {
  empty
};
