"use client";
import { createParts, usePart, usePrimitive } from "@ui-sdk/react/primitive";
import { table, tableHead } from "@/components/keyframery/core/table-core";
import { cn } from "@/lib/utils";
const {
  Header: TableHeader,
  Body: TableBodyPart,
  Footer: TableFooter,
  Row: TableRowPart,
  Cell: TableCell,
  Caption: TableCaption
} = createParts(table, { header: "thead", body: "tbody", footer: "tfoot", row: "tr", cell: "td", caption: "caption" });
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
const keyframes = "@keyframes kf-table-row{from{opacity:0;translate:0 6px;filter:blur(3px)}}" + Array.from({ length: 12 }, (_, i) => `[data-slot=table-body]>tr:nth-child(${i + 1}){--kf-row:${i}}`).join("") + "[data-slot=table-body]>tr:nth-child(n+13){--kf-row:12}";
const containerMotion = cn(
  "relative w-full overflow-x-auto overscroll-x-contain",
  "data-scroll-end:[mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)]",
  "data-scroll-start:[mask-image:linear-gradient(to_right,transparent,#000_28px)]",
  "data-scroll-start:data-scroll-end:[mask-image:linear-gradient(to_right,transparent,#000_28px,#000_calc(100%-28px),transparent)]"
);
function Table({ className, ...props }) {
  const handle = usePrimitive(table, {});
  const inner = usePart(handle, "root", {}, { ...props, className: withClass("w-full caption-bottom", className) }, "table");
  const container = usePart(handle, "container", {}, { className: containerMotion, children: inner }, "div");
  return <>
      <style href="kf-table" precedence="default">
        {keyframes}
      </style>
      {container}
    </>;
}
function TableBody({ className, ...props }) {
  return <TableBodyPart
    className={withClass(
      cn(
        "[&>tr]:animate-[kf-table-row_calc(380ms*var(--kf-speed,1)*var(--kf-flourish,1))_var(--ease-spring)_backwards]",
        "[&>tr]:[animation-delay:calc(var(--kf-row,0)*28ms*var(--kf-speed,1)*var(--kf-flourish,1))]",
        "motion-reduce:[&>tr]:animate-none"
      ),
      className
    )}
    {...props}
  />;
}
function TableRow({ className, ...props }) {
  return <TableRowPart
    className={withClass(
      "transition-[background-color] duration-[calc(160ms*var(--kf-speed,1))] ease-house motion-reduce:transition-none",
      className
    )}
    {...props}
  />;
}
function TableHead({
  sort,
  defaultSort,
  onSort,
  onSortChange,
  className,
  children,
  ...props
}) {
  const handle = usePrimitive(tableHead, { sort, defaultSort, onSort, onSortChange });
  const arrow = usePart(
    handle,
    "sort-arrow",
    {},
    {
      viewBox: "0 0 16 16",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.5,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      className: cn(
        "transition-[rotate,opacity] duration-[calc(280ms*var(--kf-speed,1))] ease-spring motion-reduce:transition-none",
        "data-[sort=descending]:rotate-180 data-[sort=none]:opacity-0"
      ),
      children: <path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7" />
    },
    "svg"
  );
  const button = usePart(
    handle,
    "sort",
    {},
    {
      children: <>
          {children}
          {arrow}
        </>
    },
    "button"
  );
  return usePart(
    handle,
    "head",
    {},
    { ...props, className, children: (state) => state.sortable ? button : children },
    "th"
  );
}
export {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow
};
