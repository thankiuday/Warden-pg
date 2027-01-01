import { createChange, definePrimitive, dispatch } from "@ui-sdk/core";
const FILTER_CLEAR = "kf-filter-clear";
const labelsOf = (options, value) => options.filter((option) => value.includes(option.value)).map((option) => option.label);
const ordered = (options, value) => [
  ...options.filter((option) => value.includes(option.value)).map((option) => option.value),
  ...value.filter((entry) => !options.some((option) => option.value === entry))
];
const filter = definePrimitive({
  name: "filter",
  options: {
    label: "string",
    options: "value",
    value: "list",
    defaultValue: "list",
    onValueChange: "callback",
    multiple: "boolean",
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback"
  },
  state: (options) => {
    const value = options.value ?? options.defaultValue ?? [];
    const list = options.options ?? [];
    return {
      label: options.label ?? "Filter",
      options: list,
      value,
      chosen: labelsOf(list, value),
      multiple: options.multiple ?? true,
      open: options.open ?? options.defaultOpen ?? false,
      query: ""
    };
  },
  sync: (options) => ({
    label: options.label ?? "Filter",
    options: options.options ?? [],
    multiple: options.multiple ?? true,
    ...options.value === void 0 ? {} : { value: options.value },
    ...options.open === void 0 ? {} : { open: options.open }
  }),
  controlled: ["value", "open", "chosen"],
  api: (context) => {
    const { store } = context;
    const change = createChange(context);
    let from = { options: store.get().options, value: store.get().value };
    context.onDestroy(
      store.subscribe(() => {
        const { options, value } = store.get();
        if (options === from.options && value === from.value) return;
        from = { options, value };
        store.set({ chosen: labelsOf(options, value) });
      })
    );
    const resolve = (name) => {
      const options = store.get().options;
      const exact = options.find((option) => option.value === name);
      if (exact) return exact.value;
      const lower = name.trim().toLowerCase();
      return options.find((option) => option.label.toLowerCase() === lower || option.value.toLowerCase() === lower)?.value ?? name;
    };
    const write = (next, reason, event) => {
      const value = ordered(store.get().options, next);
      const now = store.get().value;
      if (value.length === now.length && value.every((entry, index) => entry === now[index])) return false;
      return change("value", value, { reason, event });
    };
    const api = {
      /** Chooses exactly these values (by value or label). With `multiple: false`, only the first counts. */
      setValue(value, event) {
        const list = (Array.isArray(value) ? value : [value]).map(resolve);
        return write(store.get().multiple ? list : list.slice(0, 1), "imperative", event);
      },
      /** Adds a value if it isn't chosen, removes it if it is. */
      toggle(value, event) {
        const key = resolve(value);
        const now = store.get().value;
        if (now.includes(key)) return write(now.filter((entry) => entry !== key), "imperative", event);
        return write(store.get().multiple ? [...now, key] : [key], "imperative", event);
      },
      /** Removes every chosen value. */
      clear(event, reason = "clear-press") {
        return write([], reason, event);
      },
      /** What the combobox inside wants the value to be: a toggle, the clear row, or Backspace. */
      choose(next, details) {
        const { value: now, multiple } = store.get();
        if (next.includes(FILTER_CLEAR)) {
          api.clear(details.event);
          return;
        }
        if (multiple) {
          write([...next], details.reason, details.event);
          return;
        }
        const added = next.find((entry) => !now.includes(entry));
        write(added ? [added] : [...next].slice(-1).filter((entry) => !now.includes(entry)), details.reason, details.event);
        if (added) api.setOpen(false, { reason: "item-press", event: details.event });
      },
      /** Opens or closes the list. Opening starts the search over. */
      setOpen(open, details = {}) {
        if (open === store.get().open) return true;
        const done = change("open", open, { reason: details.reason ?? "imperative", event: details.event });
        if (done && open) store.set({ query: "" });
        return done;
      },
      /** What is typed in the list's search field. */
      search(query) {
        if (query !== store.get().query) store.set({ query });
      },
      /** The options, for agents to choose from. */
      items() {
        return store.get().options.map((option) => ({ value: option.value, label: option.label }));
      }
    };
    return api;
  },
  slots: (slot) => ({
    /* Wraps the chip and its list. Named after the facet, so the filter reads as "Status". */
    root: slot({
      role: "group",
      state: (state) => ({ value: state.value, chosen: state.chosen, open: state.open, query: state.query, active: state.value.length > 0 }),
      attrs: (state) => ({
        "aria-label": state.label,
        "data-active": state.value.length > 0 ? "" : void 0,
        "data-open": state.open ? "" : void 0,
        "data-count": String(state.value.length)
      }),
      bind: (el, part) => {
        const reset = (event) => part.api.clear(event, "reset-press");
        el.addEventListener("filter-reset", reset);
        return () => el.removeEventListener("filter-reset", reset);
      }
    })
  }),
  agent: { actions: ["setValue", "toggle", "clear"], items: (api) => api.items() }
});
const filterValues = definePrimitive({
  name: "filter-values",
  options: { value: "list", chosen: "list" },
  state: (options) => ({ value: options.value ?? [], chosen: options.chosen ?? [] }),
  sync: (options) => ({ value: options.value ?? [], chosen: options.chosen ?? [] }),
  controlled: [],
  api: () => ({}),
  slots: (slot) => ({
    root: slot({
      state: (state) => ({
        value: state.value,
        chosen: state.chosen,
        count: state.value.length,
        summary: state.chosen.length ? `, ${state.chosen.length} selected: ${state.chosen.join(", ")}` : ""
      }),
      attrs: (state) => ({
        "data-empty": state.value.length ? void 0 : "",
        "data-count": String(state.value.length)
      }),
      bind: (el) => {
        const measure = () => {
          const inner = el.querySelector("[data-filter-values-row]");
          el.style.setProperty("--filter-values-width", `${inner ? inner.offsetWidth : 0}px`);
        };
        const resize = new ResizeObserver(measure);
        const watch = () => {
          resize.disconnect();
          const inner = el.querySelector("[data-filter-values-row]");
          if (inner) resize.observe(inner);
          measure();
        };
        watch();
        const children = new MutationObserver(watch);
        children.observe(el, { childList: true });
        return () => {
          resize.disconnect();
          children.disconnect();
        };
      }
    })
  }),
  agent: { actions: [] }
});
const filterBar = definePrimitive({
  name: "filter-bar",
  options: { onReset: "callback" },
  state: (_options) => ({ active: 0 }),
  controlled: ["active"],
  api: (context) => {
    let root;
    return {
      /** @internal Where the filters are. */
      attach(el) {
        root = el;
        const count = () => {
          const active = el.querySelectorAll('[data-slot="filter"][data-active]').length;
          if (active !== context.store.get().active) context.store.set({ active });
        };
        count();
        const observer = new MutationObserver(count);
        observer.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-active"] });
        return () => {
          observer.disconnect();
          root = void 0;
        };
      },
      /** Clears every filter in the bar. */
      reset(event) {
        if (!root || !context.store.get().active) return false;
        if (dispatch(context, "onReset", null, { reason: event ? "reset-press" : "imperative", event })) return false;
        for (const el of root.querySelectorAll('[data-slot="filter"][data-active]')) el.dispatchEvent(new CustomEvent("filter-reset"));
        return true;
      }
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      state: (state) => ({ active: state.active }),
      attrs: (state) => ({ "data-active": state.active ? "" : void 0, "data-count": String(state.active) }),
      bind: (el, part) => part.api.attach(el)
    }),
    /* Stays in the page so it can slide out; while nothing is chosen it is inert and hidden. */
    reset: slot({
      role: "button",
      focus: "native",
      state: (state) => ({ active: state.active }),
      attrs: (state) => ({
        type: "button",
        "data-hidden": state.active ? void 0 : "",
        "aria-hidden": state.active ? void 0 : "true",
        inert: state.active ? void 0 : ""
      }),
      press: ({ api }, event) => api.reset(event)
    })
  }),
  agent: { actions: ["reset"] }
});
export {
  FILTER_CLEAR,
  filter,
  filterBar,
  filterValues
};
