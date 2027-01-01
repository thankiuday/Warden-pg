import { css, definePrimitive } from "@ui-sdk/core";
import { bindAgentContent } from "@/components/keyframery/core/agent-content-core";
function countText(count, max) {
  return max !== void 0 && count > max ? `${max}+` : String(count);
}
const said = (options) => options.count === void 0 ? options.text ?? "" : countText(options.count, options.max);
const fromOptions = (options) => ({
  value: said(options),
  count: options.count,
  max: options.max,
  dot: options.dot ?? false,
  countText: options.count === void 0 ? "" : countText(options.count, options.max)
});
const badge = definePrimitive({
  name: "badge",
  options: { count: "number", max: "number", dot: "boolean", text: "string" },
  state: (options) => ({ ...fromOptions(options), changes: 0 }),
  sync: (options) => {
    const next = fromOptions(options);
    return { count: next.count, max: next.max, dot: next.dot, countText: next.countText };
  },
  controlled: ["value", "count", "max"],
  api: (context) => {
    let last = said(context.options());
    context.onOptions((options) => {
      const now = said(options);
      if (now === last) return;
      last = now;
      context.store.set({ changes: context.store.get().changes + 1 });
    });
    return {};
  },
  slots: (slot) => ({
    root: slot({
      state: (state) => ({ count: state.count, countText: state.countText, dot: state.dot, changes: state.changes }),
      attrs: (state) => ({
        "data-dot": state.dot ? "" : void 0,
        "data-count": state.count === void 0 ? void 0 : String(state.count),
        "data-overflow": state.count !== void 0 && state.max !== void 0 && state.count > state.max ? "" : void 0
      }),
      bind: (el, part) => bindAgentContent(el, (value) => part.store.set({ value }))
    }),
    /* The status dot. `data-pulse` flips between "odd" and "even" on each change, so a CSS
       animation keyed on it restarts every time; it is missing until the first change. */
    dot: slot({
      present: (state) => state.dot,
      state: (state) => ({ changes: state.changes }),
      attrs: (state) => ({
        "aria-hidden": "true",
        "data-pulse": state.changes === 0 ? void 0 : state.changes % 2 ? "odd" : "even"
      })
    })
  }),
  /* Agents can read the label and count; a badge has no actions. */
  agent: { actions: [] }
});
const placesOf = (text) => text.split("").map((_, index, all) => String(all.length - index));
const roll = definePrimitive({
  name: "roll",
  options: { text: "string" },
  state: (options) => ({ text: options.text ?? "" }),
  sync: (options) => ({ text: options.text ?? "" }),
  controlled: [],
  api: () => ({}),
  slots: (slot) => ({
    root: slot({
      state: (state) => ({ text: state.text, places: placesOf(state.text) }),
      /* The digits are drawn; a reader gets the text from the component around it. */
      attrs: () => ({ "aria-hidden": "true" })
    }),
    /* One place, keyed by its position from the right ("1" is the units). A digit's column moves
       to `--d`; any other character has no `--d`. */
    digit: slot({
      props: { value: "string" },
      state: (state, part) => {
        const char = state.text.charAt(state.text.length - Number(part.key)) || "";
        return { char, digit: /\d/.test(char) ? Number(char) : void 0 };
      },
      attrs: (state, part) => {
        const char = state.text.charAt(state.text.length - Number(part.key)) || "";
        const digit = /\d/.test(char);
        return {
          "data-digit": digit ? "" : void 0,
          style: digit ? css({ "--d": Number(char) }) : void 0
        };
      }
    })
  }),
  agent: { actions: [] }
});
export {
  badge,
  countText,
  roll
};
