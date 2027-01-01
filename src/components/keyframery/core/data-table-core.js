import { announce, createChange, definePrimitive, elements } from "@ui-sdk/core";
const emptyRows = [];
const emptyColumns = [];
const emptyList = [];
const emptyFilters = {};
const defaultPageSizes = [10, 20, 30, 40, 50];
const defaultRowId = (row, index) => {
  const id = row && typeof row === "object" ? row.id : void 0;
  return id === void 0 || id === null ? String(index) : String(id);
};
function valueOf(column, row) {
  const { accessor } = column;
  if (typeof accessor === "function") return accessor(row);
  return row?.[accessor ?? column.id];
}
function textOf(value) {
  if (value === null || value === void 0) return "";
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(textOf).join(" ");
  return String(value);
}
const collator = typeof Intl !== "undefined" ? new Intl.Collator(void 0, { numeric: true, sensitivity: "base" }) : null;
function compareValues(a, b) {
  const emptyA = a === null || a === void 0 || a === "";
  const emptyB = b === null || b === void 0 || b === "";
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
  const na = a instanceof Date ? a.getTime() : a;
  const nb = b instanceof Date ? b.getTime() : b;
  if (typeof na === "number" && typeof nb === "number") return na - nb;
  if (typeof na === "boolean" && typeof nb === "boolean") return Number(na) - Number(nb);
  const sa = textOf(na);
  const sb = textOf(nb);
  return collator ? collator.compare(sa, sb) : sa < sb ? -1 : sa > sb ? 1 : 0;
}
function matchesFilter(value, chosen) {
  if (!chosen.length) return true;
  if (Array.isArray(value)) return value.some((item) => chosen.includes(textOf(item)));
  return chosen.includes(textOf(value));
}
function searchRows(rows, columns, search) {
  const needle = search.trim().toLowerCase();
  if (!needle) return rows;
  const searchable = columns.filter((column) => column.searchable);
  if (!searchable.length) return rows;
  return rows.filter((row) => searchable.some((column) => textOf(valueOf(column, row)).toLowerCase().includes(needle)));
}
function filterRows(rows, columns, filters, skip) {
  const active = columns.filter((column) => column.id !== skip && filters[column.id]?.length);
  if (!active.length) return rows;
  return rows.filter((row) => active.every((column) => matchesFilter(valueOf(column, row), filters[column.id])));
}
function sameSort(a, b) {
  return a === b || !!a && !!b && a.id === b.id && a.direction === b.direction;
}
function sortRows(rows, columns, sort) {
  if (!sort) return rows;
  const column = columns.find((c) => c.id === sort.id);
  if (!column) return rows;
  const read = column.sortValue ?? ((row) => valueOf(column, row));
  const sign = sort.direction === "descending" ? -1 : 1;
  return rows.map((row, index) => ({ row, index, key: read(row) })).sort((a, b) => {
    const compared = compareValues(a.key, b.key);
    const emptyA = a.key === null || a.key === void 0 || a.key === "";
    const emptyB = b.key === null || b.key === void 0 || b.key === "";
    return (emptyA || emptyB ? compared : compared * sign) || a.index - b.index;
  }).map((item) => item.row);
}
function facetCounts(rows, columns, filters) {
  const facets = {};
  for (const column of columns) {
    if (!column.filter) continue;
    const counts = {};
    for (const option of column.filter.options) counts[option.value] = 0;
    for (const row of filterRows(rows, columns, filters, column.id)) {
      const value = valueOf(column, row);
      for (const item of Array.isArray(value) ? value : [value]) {
        const key = textOf(item);
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
    facets[column.id] = counts;
  }
  return facets;
}
function pageCountOf(total, pageSize) {
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}
function paginateRows(rows, page, pageSize) {
  const size = Math.max(1, pageSize);
  const at = (Math.min(Math.max(1, page), pageCountOf(rows.length, size)) - 1) * size;
  return rows.slice(at, at + size);
}
function rowModel(input) {
  const getRowId = input.getRowId ?? defaultRowId;
  const ids = /* @__PURE__ */ new Map();
  input.data.forEach((row, index) => ids.set(row, getRowId(row, index)));
  const searched = searchRows(input.data, input.columns, input.search ?? "");
  const filters = input.filters ?? emptyFilters;
  const filtered = filterRows(searched, input.columns, filters);
  const sorted = sortRows(filtered, input.columns, input.sort ?? null);
  const pageSize = input.pageSize ?? 10;
  return {
    entries: paginateRows(sorted, input.page ?? 1, pageSize).map((row) => ({ id: ids.get(row) ?? "", row })),
    total: filtered.length,
    pageCount: pageCountOf(filtered.length, pageSize),
    facets: facetCounts(searched, input.columns, filters)
  };
}
const sameList = (a, b) => a.length === b.length && a.every((item, i) => item === b[i]);
const sameFilters = (a, b) => {
  const keys = /* @__PURE__ */ new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) if (!sameList(a[key] ?? emptyList, b[key] ?? emptyList)) return false;
  return true;
};
function cleanFilters(filters) {
  const next = {};
  for (const [key, values] of Object.entries(filters)) if (values?.length) next[key] = [...values];
  return next;
}
const isFiltered = (state) => state.search.trim() !== "" || Object.values(state.filters).some((values) => values.length > 0);
function inputsOf(options) {
  return {
    data: options.data ?? emptyRows,
    defs: options.columns ?? emptyColumns,
    getRowId: options.getRowId ?? defaultRowId,
    label: options.label ?? "",
    loading: options.loading ?? false,
    selectable: options.selectable ?? true,
    pageSizes: options.pageSizes ?? defaultPageSizes
  };
}
function columnInfo(defs, hidden) {
  return defs.map((column) => ({
    id: column.id,
    label: column.header,
    visible: !hidden.includes(column.id),
    sortable: column.sortable ?? true,
    hideable: column.hideable ?? true,
    filterable: !!column.filter
  }));
}
function derive(state) {
  const model = rowModel({
    data: state.data,
    columns: state.defs,
    getRowId: state.getRowId,
    search: state.search,
    filters: state.filters,
    sort: state.sort,
    page: state.page,
    pageSize: state.pageSize
  });
  return {
    model,
    columns: columnInfo(state.defs, state.hiddenColumns),
    rows: model.entries.map((entry) => entry.id),
    total: model.total,
    pageCount: model.pageCount
  };
}
function rowText(defs, row) {
  return defs.map((column) => textOf(valueOf(column, row))).filter(Boolean).slice(0, 4).join(", ");
}
const dataTable = definePrimitive({
  name: "data-table",
  options: {
    data: "value",
    columns: "value",
    getRowId: "value",
    label: "string",
    loading: "boolean",
    selectable: "boolean",
    pageSizes: "list",
    sort: "value",
    defaultSort: "value",
    onSortChange: "callback",
    search: "string",
    defaultSearch: "string",
    onSearchChange: "callback",
    filters: "value",
    defaultFilters: "value",
    onFiltersChange: "callback",
    hiddenColumns: "list",
    defaultHiddenColumns: "list",
    onHiddenColumnsChange: "callback",
    selected: "list",
    defaultSelected: "list",
    onSelectedChange: "callback",
    page: "number",
    defaultPage: "number",
    onPageChange: "callback",
    pageSize: "number",
    defaultPageSize: "number",
    onPageSizeChange: "callback"
  },
  controlled: ["sort", "search", "filters", "hiddenColumns", "selected", "page", "pageSize", "columns", "rows", "total", "pageCount", "loading"],
  state: (options) => {
    const base = {
      ...inputsOf(options),
      sort: options.sort !== void 0 ? options.sort : options.defaultSort ?? null,
      search: options.search ?? options.defaultSearch ?? "",
      filters: cleanFilters(options.filters ?? options.defaultFilters ?? emptyFilters),
      hiddenColumns: options.hiddenColumns ?? options.defaultHiddenColumns ?? emptyList,
      selected: options.selected ?? options.defaultSelected ?? emptyList,
      page: Math.max(1, options.page ?? options.defaultPage ?? 1),
      pageSize: Math.max(1, options.pageSize ?? options.defaultPageSize ?? 10),
      epoch: 0,
      direction: "none"
    };
    return { ...base, ...derive(base) };
  },
  sync: (options) => ({
    ...inputsOf(options),
    ...options.sort === void 0 ? {} : { sort: options.sort },
    ...options.search === void 0 ? {} : { search: options.search },
    ...options.filters === void 0 ? {} : { filters: cleanFilters(options.filters) },
    ...options.hiddenColumns === void 0 ? {} : { hiddenColumns: options.hiddenColumns },
    ...options.selected === void 0 ? {} : { selected: options.selected },
    ...options.page === void 0 ? {} : { page: Math.max(1, options.page) },
    ...options.pageSize === void 0 ? {} : { pageSize: Math.max(1, options.pageSize) }
  }),
  api: (context) => {
    const { store } = context;
    const change = createChange(context);
    const inputKeys = ["data", "defs", "getRowId", "search", "filters", "sort", "page", "pageSize", "hiddenColumns"];
    let from = store.get();
    context.onDestroy(
      store.subscribe(() => {
        const now = store.get();
        const sortChanged = !sameSort(now.sort, from.sort);
        if (!sortChanged && inputKeys.every((key) => key === "sort" || now[key] === from[key])) return;
        const reordered = sortChanged || now.page !== from.page || now.pageSize !== from.pageSize;
        const direction = now.page > from.page ? "forward" : now.page < from.page ? "backward" : sortChanged ? "none" : now.direction;
        const derived = derive(now);
        from = { ...now, ...derived };
        store.set({ ...derived, ...reordered ? { epoch: now.epoch + 1, direction } : {} });
        from = store.get();
        if (now.page > derived.pageCount) change("page", derived.pageCount, { reason: "data-change" });
      })
    );
    const pageTo = (page, reason, event) => {
      const { pageCount } = store.get();
      const next = Math.min(Math.max(1, Math.round(page)), pageCount);
      if (next === store.get().page) return false;
      return change("page", next, { reason, event });
    };
    const firstPage = (reason) => {
      if (store.get().page !== 1) change("page", 1, { reason });
    };
    const setFilters = (filters, reason, event) => {
      const next = cleanFilters(filters);
      if (sameFilters(next, store.get().filters)) return false;
      const done = change("filters", next, { reason, event });
      firstPage("filter-change");
      return done;
    };
    const setSelected = (ids, reason, event) => {
      const next = [...new Set(ids)];
      if (sameList(next, store.get().selected)) return false;
      return change("selected", next, { reason, event });
    };
    const setHidden = (hidden, reason, event) => {
      const { defs } = store.get();
      const next = defs.filter((c) => hidden.includes(c.id) && (c.hideable ?? true)).map((c) => c.id);
      if (defs.length && next.length >= defs.length) return false;
      if (sameList(next, store.get().hiddenColumns)) return false;
      return change("hiddenColumns", next, { reason, event });
    };
    const keepFocus = (clear) => {
      const active = typeof document === "undefined" ? null : document.activeElement;
      const bar = elements(context, "bulk-bar")[0]?.el;
      const inBar = !!(active && bar && bar.contains(active));
      const done = clear();
      if (done && inBar) {
        const content = elements(context, "content")[0]?.el;
        content?.querySelector('[role="checkbox"]:not([aria-disabled="true"]), button:not([disabled]), [tabindex="0"]')?.focus();
      }
      return done;
    };
    const column = (id) => store.get().defs.find((c) => c.id === id || c.header.toLowerCase() === String(id).toLowerCase());
    return {
      /* ---- sort */
      /** Sorts by a column ("ascending" or "descending"), or clears the sort with "none". */
      setSort(columnId, direction = "ascending", event) {
        const target = column(columnId);
        if (direction === "none" || !target) {
          if (store.get().sort === null) return false;
          return change("sort", null, { reason: event ? "item-press" : "agent", event });
        }
        if (!(target.sortable ?? true)) return false;
        const now = store.get().sort;
        if (now?.id === target.id && now.direction === direction) return false;
        return change("sort", { id: target.id, direction }, { reason: event ? "item-press" : "agent", event });
      },
      /** Turns a column's sort over: unsorted or descending becomes ascending, ascending descending. */
      toggleSort(columnId, event) {
        const now = store.get().sort;
        const target = column(columnId);
        if (!target) return false;
        const direction = now?.id === target.id && now.direction === "ascending" ? "descending" : "ascending";
        return this.setSort(target.id, direction, event);
      },
      /** Removes the sort, so rows return to their original order. Returns `false` if nothing was sorted. */
      clearSort: () => store.get().sort === null ? false : change("sort", null, { reason: "agent" }),
      /* ---- search */
      /** Searches the searchable columns. An empty string clears the search. */
      setSearch(text, event) {
        const next = String(text ?? "");
        if (next === store.get().search) return false;
        const done = change("search", next, { reason: event ? "input-change" : "agent", event });
        firstPage("filter-change");
        return done;
      },
      /** Clears the search. Returns `false` if there was none. */
      clearSearch: (event) => {
        if (!store.get().search) return false;
        const done = change("search", "", { reason: event ? "clear-press" : "agent", event });
        firstPage("filter-change");
        return done;
      },
      /* ---- filters */
      /** Keeps only rows whose column holds one of these values. An empty list clears that filter. */
      setFilter(columnId, values, event) {
        const target = column(columnId);
        if (!target?.filter) return false;
        const options = target.filter.options;
        const mapped = (Array.isArray(values) ? values : [values]).map((v) => options.find((o) => o.value === v || [o.value, o.label ?? ""].some((name) => name.toLowerCase() === String(v).toLowerCase()))?.value ?? String(v));
        return setFilters({ ...store.get().filters, [target.id]: mapped }, event ? "item-press" : "agent", event);
      },
      /** Adds a value to a column's filter, or takes it out. */
      toggleFilterValue(columnId, value, event) {
        const target = column(columnId);
        if (!target?.filter) return false;
        const now = store.get().filters[target.id] ?? emptyList;
        return this.setFilter(target.id, now.includes(value) ? now.filter((v) => v !== value) : [...now, value], event);
      },
      /** Removes the filter on a column. Returns `false` if it had none. */
      clearFilter(columnId, event) {
        const target = column(columnId);
        if (!target) return false;
        return setFilters({ ...store.get().filters, [target.id]: [] }, event ? "clear-press" : "agent", event);
      },
      /** Clears the search and every filter: the toolbar's Reset. */
      resetFilters(event) {
        const reason = event ? "clear-press" : "agent";
        const searched = store.get().search ? change("search", "", { reason, event }) : false;
        const filtered = setFilters({}, reason, event);
        firstPage("filter-change");
        return searched || filtered;
      },
      /* ---- columns */
      /** Hides a column. Returns `false` if it is already hidden or cannot be hidden. */
      hideColumn(columnId, event) {
        const target = column(columnId);
        if (!target) return false;
        return setHidden([...store.get().hiddenColumns, target.id], event ? "item-press" : "agent", event);
      },
      /** Shows a hidden column again. Returns `false` if it is already shown. */
      showColumn(columnId, event) {
        const target = column(columnId);
        if (!target) return false;
        return setHidden(store.get().hiddenColumns.filter((id) => id !== target.id), event ? "item-press" : "agent", event);
      },
      /** Hides a shown column, or shows a hidden one. */
      toggleColumn(columnId, event) {
        const target = column(columnId);
        if (!target) return false;
        return store.get().hiddenColumns.includes(target.id) ? this.showColumn(target.id, event) : this.hideColumn(target.id, event);
      },
      /* ---- selection */
      /** Selects these rows (by id) and only these. */
      setSelected: (ids, event) => setSelected(Array.isArray(ids) ? ids.map(String) : [String(ids)], event ? "item-press" : "agent", event),
      /** Adds rows (by id) to the selection. */
      selectRows: (ids, event) => setSelected([...store.get().selected, ...Array.isArray(ids) ? ids.map(String) : [String(ids)]], event ? "item-press" : "agent", event),
      /** Selects a row, or deselects it if it is already selected. */
      toggleRow(id, event) {
        const now = store.get().selected;
        const key = String(id);
        return setSelected(now.includes(key) ? now.filter((x) => x !== key) : [...now, key], event ? "item-press" : "agent", event);
      },
      /** Selects every row on this page, or lets go of them when all are selected. */
      togglePage(event) {
        const { selected, rows } = store.get();
        const all = rows.length > 0 && rows.every((id) => selected.includes(id));
        return setSelected(all ? selected.filter((id) => !rows.includes(id)) : [...selected, ...rows], "select-all", event);
      },
      /** Adds every row on the current page to the selection. */
      selectPage: () => setSelected([...store.get().selected, ...store.get().rows], "agent"),
      /** Deselects every row. */
      clearSelection: (event) => keepFocus(() => setSelected([], event?.type === "keydown" ? "escape-key" : event ? "clear-press" : "agent", event)),
      /* ---- pages */
      /** Goes to a page, from 1. */
      setPage: (page, event) => pageTo(Number(page), event ? "item-press" : "agent", event),
      /** Goes to the next page. Returns `false` on the last page. */
      nextPage: (event) => pageTo(store.get().page + 1, event ? "item-press" : "agent", event),
      /** Goes to the previous page. Returns `false` on the first page. */
      previousPage: (event) => pageTo(store.get().page - 1, event ? "item-press" : "agent", event),
      /** Shows this many rows per page, and goes back to the first page. */
      setPageSize(size, event) {
        const next = Math.max(1, Math.round(Number(size)));
        if (!Number.isFinite(next) || next === store.get().pageSize) return false;
        const done = change("pageSize", next, { reason: event ? "page-size-change" : "agent", event });
        firstPage("page-size-change");
        return done;
      },
      /* ---- reading */
      /** The rows of this page, for agents: each row's id and a short line of its values. */
      visibleRows() {
        const { model, defs, hiddenColumns } = store.get();
        const shown = defs.filter((c) => !hiddenColumns.includes(c.id));
        return model.entries.map((entry) => ({ value: entry.id, label: rowText(shown, entry.row) }));
      },
      /** A short line of a row's values, to name its checkbox. */
      rowLabel(id) {
        const { model, defs } = store.get();
        const entry = model.entries.find((e) => e.id === id);
        return entry ? rowText(defs, entry.row) : id;
      },
      /* ---- the element */
      /** Escape inside the table clears the selection, unless something inside used it first. */
      keydown(event, el) {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (!(event.target instanceof Node) || !el.contains(event.target)) return;
        if (!store.get().selected.length) return;
        event.preventDefault();
        keepFocus(() => setSelected([], "escape-key", event));
      },
      /** Tells screen readers how many rows match and how many are selected, as those change. */
      announcements(el) {
        const doc = el.ownerDocument;
        let last = store.get();
        let timer;
        const stop = store.subscribe(() => {
          const now = store.get();
          if (now.selected !== last.selected && now.selected.length !== last.selected.length) {
            const n = now.selected.length;
            announce(n ? `${n} ${n === 1 ? "row" : "rows"} selected` : "Selection cleared", { doc });
          }
          if (now.search !== last.search || now.filters !== last.filters) {
            clearTimeout(timer);
            timer = setTimeout(() => {
              const total = store.get().total;
              announce(`${total} ${total === 1 ? "result" : "results"}`, { doc });
            }, 600);
          }
          last = now;
        });
        return () => {
          clearTimeout(timer);
          stop();
        };
      }
    };
  },
  slots: (slot) => {
    const pageSelection = (state) => {
      const onPage = state.rows.filter((id) => state.selected.includes(id)).length;
      return onPage === 0 ? "none" : onPage === state.rows.length ? "all" : "some";
    };
    const visibleDefs = (state) => state.defs.filter((c) => !state.hiddenColumns.includes(c.id));
    return {
      /* The whole list screen. Name it with `label` (or `aria-label`). */
      root: slot({
        role: "group",
        state: (state) => ({ loading: state.loading, filtered: isFiltered(state), selectedCount: state.selected.length, total: state.total }),
        attrs: (state) => ({
          "aria-label": state.label || void 0,
          "data-loading": state.loading ? "" : void 0,
          "data-filtered": isFiltered(state) ? "" : void 0,
          "data-selecting": state.selected.length ? "" : void 0
        }),
        on: {
          keydown: (event, { el, api }) => {
            if (el) api.keydown(event, el);
          }
        },
        bind: (el, part) => part.api.announcements(el)
      }),
      /* The row above the table: search, filters, Reset, then View. */
      toolbar: slot({
        state: (state) => ({ filtered: isFiltered(state) }),
        attrs: (state) => ({ "data-filtered": isFiltered(state) ? "" : void 0 })
      }),
      /* Holds the search field. */
      search: slot({
        present: (state) => state.defs.some((c) => c.searchable),
        state: (state) => ({
          value: state.search,
          label: `Search by ${state.defs.filter((c) => c.searchable).map((c) => c.header.toLowerCase()).join(" and ")}`,
          disabled: state.loading
        })
      }),
      /* Holds a filter chip per filterable column, with the counts from the row model. */
      filters: slot({
        state: (state) => ({
          items: state.defs.filter((c) => c.filter).map((c) => ({
            id: c.id,
            title: c.filter?.title ?? c.header,
            selected: state.filters[c.id] ?? emptyList,
            options: (c.filter?.options ?? []).map((o) => ({ value: o.value, label: o.label ?? o.value, count: state.model.facets[c.id]?.[o.value] ?? 0, icon: o.icon }))
          }))
        })
      }),
      /* Holds Reset, which shows only while the search or a filter is on. The renderer makes it inert while hidden. */
      reset: slot({
        state: (state) => ({ shown: isFiltered(state) }),
        attrs: (state) => ({
          "data-shown": isFiltered(state) ? "" : void 0,
          "aria-hidden": isFiltered(state) ? void 0 : "true"
        })
      }),
      /* Holds View, the "Toggle columns" menu. */
      view: slot({
        state: (state) => ({ columns: state.columns.filter((c) => c.hideable) })
      }),
      /* Holds the table: headers, rows, the empty state and the loading rows. */
      content: slot({
        state: (state) => ({
          loading: state.loading,
          empty: !state.loading && state.total === 0,
          entries: state.model.entries,
          columns: visibleDefs(state),
          allColumns: state.defs,
          sort: state.sort,
          selectable: state.selectable,
          selected: state.selected,
          pageSelection: pageSelection(state),
          pageSize: state.pageSize,
          epoch: state.epoch,
          direction: state.direction,
          label: state.label
        }),
        attrs: (state) => ({
          "aria-busy": state.loading ? "true" : void 0,
          "data-loading": state.loading ? "" : void 0,
          "data-direction": state.direction
        })
      }),
      /* One column's header: it reports its sort with `aria-sort`. Keyed by the column's id. */
      head: slot({
        props: { value: "key" },
        state: (state, part) => {
          const c = state.defs.find((d) => d.id === part.key);
          return {
            sort: state.sort?.id === part.key ? state.sort.direction : "none",
            sortable: c?.sortable ?? true,
            hideable: c?.hideable ?? true,
            label: c?.header ?? part.key
          };
        },
        attrs: (state, part) => {
          const c = state.defs.find((d) => d.id === part.key);
          const sortable = c?.sortable ?? true;
          const sort = state.sort?.id === part.key ? state.sort.direction : "none";
          return {
            "aria-sort": sortable ? sort : void 0,
            "data-sorted": sortable ? sort : void 0,
            "data-column": part.key,
            "data-align": c?.align ?? "start"
          };
        }
      }),
      /* One row. Keyed by the row's id. */
      row: slot({
        props: { value: "key" },
        state: (state, part) => ({ selected: state.selected.includes(part.key) }),
        attrs: (state, part) => ({
          "data-row": part.key,
          "data-selected": state.selected.includes(part.key) ? "" : void 0,
          "aria-selected": state.selectable ? String(state.selected.includes(part.key)) : void 0
        })
      }),
      /* Shown in place of the rows when nothing matches. */
      empty: slot({
        present: (state) => !state.loading && state.total === 0,
        state: (state) => ({ filtered: isFiltered(state), search: state.search })
      }),
      /* Under the table: the selection count, "Rows per page", "Page X of Y" and the pages. */
      footer: slot({
        state: (state) => ({
          page: state.page,
          pageCount: state.pageCount,
          pageSize: state.pageSize,
          pageSizes: state.pageSizes.includes(state.pageSize) ? state.pageSizes : [...state.pageSizes, state.pageSize].sort((a, b) => a - b),
          total: state.total,
          selectedCount: state.selected.length,
          selectable: state.selectable
        })
      }),
      /* The bar that rises from the bottom centre while rows are selected. The renderer makes it inert while closed. */
      "bulk-bar": slot({
        state: (state) => ({ open: state.selected.length > 0, count: state.selected.length, selected: state.selected }),
        attrs: (state) => ({
          "data-open": state.selected.length ? "" : void 0,
          "data-closed": state.selected.length ? void 0 : "",
          "aria-hidden": state.selected.length ? void 0 : "true"
        })
      })
    };
  },
  agent: {
    actions: [
      "setSort",
      "clearSort",
      "setSearch",
      "clearSearch",
      "setFilter",
      "clearFilter",
      "resetFilters",
      "hideColumn",
      "showColumn",
      "setPage",
      "nextPage",
      "previousPage",
      "setPageSize",
      "setSelected",
      "selectRows",
      "toggleRow",
      "selectPage",
      "clearSelection"
    ],
    items: (api) => api.visibleRows()
  }
});
export {
  compareValues,
  dataTable,
  facetCounts,
  filterRows,
  pageCountOf,
  paginateRows,
  rowModel,
  searchRows,
  sortRows,
  textOf,
  valueOf
};
