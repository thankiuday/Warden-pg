import { announce, css, definePrimitive } from "@ui-sdk/core";
const fromOptions = (options) => ({
  layout: options.layout ?? "rows",
  columns: Math.max(1, Math.min(4, options.columns ?? 2)),
  truncate: options.truncate ?? false
});
function readText(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof Element)) return "";
  if (node.matches('[aria-hidden="true"], [hidden], [data-agent-hidden], [data-slot="description-list-actions"], .sr-only')) return "";
  if (node.hasAttribute("data-agent-secret")) return "[redacted]";
  return Array.from(node.childNodes, readText).join(" ");
}
const clean = (text) => text.replace(/\s+/g, " ").trim();
function valueOf(item) {
  const value = item.querySelector('[data-slot="description-list-value"]') ?? item.querySelector('[data-slot="description-list-details"]');
  return value ? clean(readText(value)) : "";
}
function labelOf(item) {
  const term = item.querySelector('[data-slot="description-list-term"]');
  return term ? clean(readText(term)) : "";
}
const descriptionList = definePrimitive({
  name: "description-list",
  options: { layout: "string", columns: "number", truncate: "boolean" },
  state: (options) => ({ ...fromOptions(options), items: [] }),
  sync: (options) => fromOptions(options),
  controlled: ["items", "layout"],
  api: (context) => ({
    /** @internal Reads every label and value from the page into `items`. */
    read(el) {
      const items = Array.from(el.querySelectorAll('[data-slot="description-list-item"]'), (item) => ({
        label: labelOf(item),
        value: valueOf(item)
      })).filter((item) => item.label || item.value);
      const now = context.store.get().items;
      if (items.length === now.length && items.every((item, index) => item.label === now[index].label && item.value === now[index].value)) return;
      context.store.set({ items });
    }
  }),
  slots: (slot) => ({
    root: slot({
      state: (state) => ({ layout: state.layout, columns: state.columns, truncate: state.truncate }),
      attrs: (state) => ({
        "data-layout": state.layout,
        "data-truncate": state.truncate ? "" : void 0,
        style: css({ "--description-list-columns": state.columns })
      }),
      bind: (el, part) => {
        part.api.read(el);
        const observer = new MutationObserver(() => part.api.read(el));
        observer.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["aria-hidden", "hidden"] });
        return () => observer.disconnect();
      }
    }),
    /* One label with its value. A `div` around a `dt` and its `dd`s is valid inside a `dl`. */
    item: slot({
      props: { value: "string" },
      state: (state) => ({ layout: state.layout }),
      attrs: (state) => ({ "data-layout": state.layout })
    }),
    term: slot({}),
    details: slot({
      state: (state) => ({ truncate: state.truncate }),
      attrs: (state) => ({ "data-truncate": state.truncate ? "" : void 0 })
    }),
    /* The value itself, beside any actions. Truncated, it carries its full text as a title. */
    value: slot({
      state: (state) => ({ truncate: state.truncate }),
      attrs: (state) => ({ "data-truncate": state.truncate ? "" : void 0 }),
      bind: (el, part) => {
        const title = () => {
          const text = clean(readText(el));
          if (part.store.get().truncate && text) el.setAttribute("title", text);
          else el.removeAttribute("title");
        };
        title();
        const observer = new MutationObserver(title);
        observer.observe(el, { subtree: true, childList: true, characterData: true });
        const stop = part.store.subscribe(title);
        return () => {
          observer.disconnect();
          stop();
        };
      }
    }),
    /* Buttons or links that act on the value: a copy button, an Edit link. */
    actions: slot({})
  }),
  /* Agents read every label and value; the list itself has no actions. */
  agent: { actions: [] }
});
const descriptionListCopy = definePrimitive({
  name: "description-list-copy",
  options: { value: "string", label: "string", onCopy: "callback" },
  state: (options) => ({
    copied: false,
    text: options.value ?? "",
    label: options.label ?? ""
  }),
  sync: (options) => ({
    ...options.value === void 0 ? {} : { text: options.value },
    ...options.label === void 0 ? {} : { label: options.label }
  }),
  controlled: ["copied", "text"],
  api: (context) => {
    let timer;
    let button;
    context.onDestroy(() => clearTimeout(timer));
    const write = async (text) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.append(area);
        area.select();
        document.execCommand("copy");
        area.remove();
      }
    };
    return {
      /** @internal Reads the value and label beside the button, when they weren't given. */
      attach(el) {
        button = el;
        const item = el.closest('[data-slot="description-list-item"]');
        if (!item) return () => {
        };
        const read = () => {
          const options = context.options();
          const next = {};
          if (options.value === void 0) next.text = valueOf(item);
          if (options.label === void 0) next.label = labelOf(item);
          const now = context.store.get();
          if ((next.text ?? now.text) !== now.text || (next.label ?? now.label) !== now.label) context.store.set(next);
        };
        read();
        const observer = new MutationObserver(read);
        observer.observe(item, { subtree: true, childList: true, characterData: true });
        return () => {
          observer.disconnect();
          button = void 0;
        };
      },
      /** Copies the value, says "Copied" on the button for two seconds and tells screen readers. */
      async copy() {
        const { text } = context.store.get();
        await write(text);
        clearTimeout(timer);
        context.store.set({ copied: true });
        announce("Copied");
        context.options().onCopy?.(text);
        const speed = button && parseFloat(getComputedStyle(button).getPropertyValue("--kf-speed")) || 1;
        timer = setTimeout(() => context.store.set({ copied: false }), 2e3 * speed);
      }
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "button",
      focus: "native",
      state: (state) => ({ copied: state.copied }),
      attrs: (state) => ({
        type: "button",
        "aria-label": state.copied ? "Copied" : state.label ? `Copy ${state.label}` : "Copy",
        "data-copied": state.copied ? "" : void 0
      }),
      press: ({ api }) => void api.copy(),
      bind: (el, part) => part.api.attach(el)
    })
  }),
  agent: { actions: ["copy"] }
});
export {
  descriptionList,
  descriptionListCopy
};
