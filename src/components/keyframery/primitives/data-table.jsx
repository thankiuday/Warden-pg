"use client";
import { usePart, usePrimitive } from "@ui-sdk/react/primitive";
import * as React from "react";
import { dataTable } from "@/components/keyframery/core/data-table-core";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
const keyframes = "@keyframes kf-data-table-row{from{opacity:0;translate:0 var(--kf-dt-from,8px);filter:blur(3px)}}";
const dataTableBodyMotion = cn(
  "[&>tr]:animate-[kf-data-table-row_calc(420ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)_backwards]",
  "[&>tr]:[animation-delay:calc(var(--kf-row,0)*30ms*var(--kf-speed,1)*var(--kf-flourish,1))]",
  "[[data-direction=backward]_&]:[--kf-dt-from:-8px]",
  "motion-reduce:[&>tr]:animate-none"
);
const dataTableCellMotion = cn(
  "transition-[padding] duration-[calc(320ms*var(--kf-speed,1))] ease-house motion-reduce:transition-none",
  "data-leaving:px-0! data-leaving:duration-[calc(240ms*var(--kf-speed,1))]",
  "[&>[data-data-table-cell]]:[interpolate-size:allow-keywords] [&>[data-data-table-cell]]:w-auto [&>[data-data-table-cell]]:overflow-hidden",
  "[&>[data-data-table-cell]]:transition-[width,opacity,filter] [&>[data-data-table-cell]]:duration-[calc(360ms*var(--kf-speed,1))] [&>[data-data-table-cell]]:ease-house",
  "[&>[data-data-table-cell]]:starting:w-0 [&>[data-data-table-cell]]:starting:opacity-0 [&>[data-data-table-cell]]:starting:blur-[calc(4px*var(--kf-flourish,1))]",
  "data-leaving:[&>[data-data-table-cell]]:w-0 data-leaving:[&>[data-data-table-cell]]:opacity-0 data-leaving:[&>[data-data-table-cell]]:blur-[calc(4px*var(--kf-flourish,1))] data-leaving:[&>[data-data-table-cell]]:duration-[calc(240ms*var(--kf-speed,1))]",
  "motion-reduce:[&>[data-data-table-cell]]:transition-none"
);
const LEAVE_MS = 260;
function useColumnPresence(all, visible) {
  const ids = visible.map((c) => c.id).join("\0");
  const [seen, setSeen] = React.useState(ids);
  const [leaving, setLeaving] = React.useState([]);
  const ref = React.useRef(null);
  if (seen !== ids) {
    const now = ids ? ids.split("\0") : [];
    const gone = (seen ? seen.split("\0") : []).filter((id) => !now.includes(id));
    setSeen(ids);
    setLeaving((current) => [.../* @__PURE__ */ new Set([...current.filter((id) => !now.includes(id)), ...gone])]);
  }
  React.useEffect(() => {
    if (!leaving.length) return;
    const el = ref.current;
    const speed = el && parseFloat(getComputedStyle(el).getPropertyValue("--kf-speed")) || 1;
    const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const done = leaving;
    const timer = setTimeout(() => setLeaving((current) => current.filter((id) => !done.includes(id))), reduce ? 0 : LEAVE_MS * speed);
    return () => clearTimeout(timer);
  }, [leaving]);
  const shown = all.filter((c) => visible.some((v) => v.id === c.id) || leaving.includes(c.id));
  return { columns: shown.map((column) => ({ column, leaving: leaving.includes(column.id) })), ref };
}
const DataTableHandle = React.createContext(null);
function DataTableRoot({
  data,
  columns,
  getRowId,
  label,
  loading,
  selectable,
  pageSizes,
  sort,
  defaultSort,
  onSortChange,
  search,
  defaultSearch,
  onSearchChange,
  filters,
  defaultFilters,
  onFiltersChange,
  hiddenColumns,
  defaultHiddenColumns,
  onHiddenColumnsChange,
  selected,
  defaultSelected,
  onSelectedChange,
  page,
  defaultPage,
  onPageChange,
  pageSize,
  defaultPageSize,
  onPageSizeChange,
  className,
  children,
  ...props
}) {
  const handle = usePrimitive(dataTable, {
    data,
    columns,
    getRowId,
    label,
    loading,
    selectable,
    pageSizes,
    sort,
    defaultSort,
    onSortChange,
    search,
    defaultSearch,
    onSearchChange,
    filters,
    defaultFilters,
    onFiltersChange,
    hiddenColumns,
    defaultHiddenColumns,
    onHiddenColumnsChange,
    selected,
    defaultSelected,
    onSelectedChange,
    page,
    defaultPage,
    onPageChange,
    pageSize,
    defaultPageSize,
    onPageSizeChange
  });
  const root = usePart(
    handle,
    "root",
    {},
    { ...props, className: withClass("@container/data-table relative flex min-w-0 flex-col", className), children },
    "div"
  );
  return <>
      <style href="kf-data-table" precedence="default">
        {keyframes}
      </style>
      <DataTableHandle value={handle}>{root}</DataTableHandle>
    </>;
}
function useDataTable() {
  const handle = React.use(DataTableHandle);
  if (!handle) throw new Error("useDataTable must be used inside a DataTable");
  return handle.api;
}
function slotPart(slot, base = "") {
  return function DataTablePart({ className, ...props }) {
    return usePart(dataTable, slot, {}, { ...props, className: withClass(base, className) }, "div");
  };
}
const DataTableToolbar = slotPart("toolbar");
const DataTableSearch = slotPart("search");
const DataTableFilters = slotPart("filters");
const DataTableContent = slotPart("content");
const DataTableView = slotPart("view");
const DataTableEmpty = slotPart("empty");
const DataTableFooter = slotPart("footer");
function DataTableReset({ className, children, ...props }) {
  return usePart(
    dataTable,
    "reset",
    {},
    {
      ...props,
      className: withClass(
        cn(
          "grid grid-cols-[0fr] opacity-0 -translate-x-2 blur-[calc(3px*var(--kf-flourish,1))] data-shown:grid-cols-[1fr] data-shown:translate-x-0 data-shown:opacity-100 data-shown:blur-none",
          "transition-[grid-template-columns,opacity,translate,filter] duration-[calc(200ms*var(--kf-speed,1))] ease-house",
          "data-shown:duration-[calc(380ms*var(--kf-speed,1))] data-shown:ease-spring",
          "[&>*]:min-w-0 [&>*]:overflow-hidden data-shown:[&>*]:overflow-visible",
          "motion-reduce:transition-none"
        ),
        className
      ),
      children: (state) => (
        /* While hidden it can't be reached. */
        <div inert={!state.shown}>{typeof children === "function" ? children(state) : children}</div>
      )
    },
    "div"
  );
}
function DataTableHead({ value, className, ...props }) {
  return usePart(dataTable, "head", { value }, { ...props, className }, "th");
}
function DataTableRow({ value, className, ...props }) {
  return usePart(dataTable, "row", { value }, { ...props, className }, "tr");
}
function DataTableBulkBar({ className, children, ...props }) {
  return usePart(
    dataTable,
    "bulk-bar",
    {},
    {
      ...props,
      className: withClass(
        cn(
          /* Height: while rows are selected the bar has a room of its own between the content and
             what follows, opened once on the first selection and closed when it clears, so it never
             covers a row. While the content runs past the screen it floats at the bottom of the view.
             Its rise is feedback (fade, 8px, 0.96); the extra travel and the blur scale with --kf-flourish.
             Rise and sink are one transition, so selecting again while it sinks turns it around from
             where it is instead of starting the rise over from the bottom. */
          "pointer-events-none sticky bottom-4 z-20 flex justify-center",
          "-mt-3 h-0 data-open:mt-0 data-open:h-[var(--data-table-bar-room,2.5rem)]",
          "transition-[height,margin-top] duration-[calc(240ms*var(--kf-speed,1))] ease-house data-open:duration-[calc(380ms*var(--kf-speed,1))]",
          "[&>*]:pointer-events-auto [&>*]:absolute [&>*]:bottom-0 [&>*]:origin-bottom",
          "[&>*]:transition-[opacity,translate,scale,filter]",
          "data-open:[&>*]:duration-[calc(460ms*var(--kf-speed,1))] data-open:[&>*]:ease-spring",
          "data-closed:[&>*]:pointer-events-none data-closed:[&>*]:translate-y-[calc(8px+6px*var(--kf-flourish,1))] data-closed:[&>*]:scale-[calc(0.96-0.02*var(--kf-flourish,1))] data-closed:[&>*]:opacity-0 data-closed:[&>*]:blur-[calc(6px*var(--kf-flourish,1))]",
          "data-closed:[&>*]:duration-[calc(160ms*var(--kf-speed,1))] data-closed:[&>*]:ease-house",
          "motion-reduce:transition-none motion-reduce:[&>*]:transition-none"
        ),
        className
      ),
      children: (state) => <div inert={!state.open}>{typeof children === "function" ? children(state) : children}</div>
    },
    "div"
  );
}
import {
  dataTable as dataTable2,
  facetCounts,
  filterRows,
  paginateRows,
  rowModel,
  searchRows,
  sortRows
} from "@/components/keyframery/core/data-table-core";
export {
  DataTableBulkBar,
  DataTableContent,
  DataTableEmpty,
  DataTableFilters,
  DataTableFooter,
  DataTableHead,
  DataTableReset,
  DataTableRoot,
  DataTableRow,
  DataTableSearch,
  DataTableToolbar,
  DataTableView,
  dataTable2 as dataTable,
  dataTableBodyMotion,
  dataTableCellMotion,
  facetCounts,
  filterRows,
  paginateRows,
  rowModel,
  searchRows,
  sortRows,
  useColumnPresence,
  useDataTable
};
