import { createChange, definePrimitive, dispatch } from "@ui-sdk/core";
import { bindAgentContent } from "@/components/keyframery/core/agent-content-core";
const table = definePrimitive({
  name: "table",
  state: () => ({ content: "", scrollStart: false, scrollEnd: false }),
  controlled: ["content", "scrollStart", "scrollEnd"],
  api: (context) => ({
    /** Reads how far the container is scrolled and marks the sides it can still scroll toward. */
    measure(el) {
      const max = el.scrollWidth - el.clientWidth;
      const at = Math.abs(el.scrollLeft);
      const next = { scrollStart: at > 1, scrollEnd: max - at > 1 };
      const now = context.store.get();
      if (next.scrollStart !== now.scrollStart || next.scrollEnd !== now.scrollEnd) context.store.set(next);
    }
  }),
  slots: (slot) => ({
    /* Scrolls sideways when the table is wider than the space it has. */
    container: slot({
      state: (state) => ({ scrollStart: state.scrollStart, scrollEnd: state.scrollEnd }),
      attrs: (state) => ({
        "data-scroll-start": state.scrollStart ? "" : void 0,
        "data-scroll-end": state.scrollEnd ? "" : void 0
      }),
      bind: (el, part) => {
        const measure = () => part.api.measure(el);
        measure();
        const resize = new ResizeObserver(measure);
        resize.observe(el);
        if (el.firstElementChild) resize.observe(el.firstElementChild);
        el.addEventListener("scroll", measure, { passive: true });
        return () => {
          resize.disconnect();
          el.removeEventListener("scroll", measure);
        };
      }
    }),
    root: slot({
      bind: (el, part) => bindAgentContent(el, (content) => part.store.set({ content }))
    }),
    header: slot({}),
    body: slot({}),
    footer: slot({}),
    row: slot({
      props: { selected: "boolean" },
      state: (_state, part) => ({ selected: part.props.selected ?? false }),
      attrs: (_state, part) => ({
        "data-selected": part.props.selected ? "" : void 0,
        "aria-selected": part.props.selected === void 0 ? void 0 : String(part.props.selected)
      })
    }),
    cell: slot({}),
    caption: slot({})
  }),
  /* The table is readable data; sortable headers expose their own actions. */
  agent: { actions: [] }
});
const isSortable = (options) => options.onSort !== void 0 || options.onSortChange !== void 0 || options.defaultSort !== void 0;
const tableHead = definePrimitive({
  name: "table",
  label: "table-head",
  options: { sort: "string", defaultSort: "string", onSortChange: "callback", onSort: "callback" },
  controlled: ["sort", "sortable"],
  state: (options) => ({
    sort: options.sort ?? options.defaultSort ?? "none",
    sortable: isSortable(options)
  }),
  sync: (options) => ({ ...options.sort === void 0 ? {} : { sort: options.sort }, sortable: isSortable(options) }),
  api: (context) => {
    const change = createChange(context);
    return {
      /** Turns the sort over: ascending becomes descending, anything else ascending. */
      toggleSort(event) {
        const { sort, sortable } = context.store.get();
        if (!sortable) return false;
        const next = sort === "ascending" ? "descending" : "ascending";
        if (dispatch(context, "onSort", next, { reason: "press", event })) return false;
        return change("sort", next, { reason: "press", event });
      }
    };
  },
  slots: (slot) => ({
    head: slot({
      state: (state) => ({ sort: state.sort, sortable: state.sortable }),
      attrs: (state) => ({
        "aria-sort": state.sortable ? state.sort : void 0,
        "data-sort": state.sortable ? state.sort : void 0
      })
    }),
    /* The whole label is the button, so it is easy to hit. */
    sort: slot({
      present: (state) => state.sortable,
      state: (state) => ({ sort: state.sort }),
      attrs: (state) => ({ type: "button", "data-sort": state.sort }),
      press: ({ api }, event) => api.toggleSort(event)
    }),
    "sort-arrow": slot({
      present: (state) => state.sortable,
      state: (state) => ({ sort: state.sort }),
      attrs: (state) => ({ "aria-hidden": "true", "data-sort": state.sort })
    })
  }),
  agent: { actions: ["toggleSort"], shown: (state) => state.sortable }
});
export {
  table,
  tableHead
};
