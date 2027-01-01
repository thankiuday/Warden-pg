"use client";
export * from "@/components/keyframery/primitives/pagination";
import {
  Pagination as PaginationRoot,
  PaginationEllipsis as PaginationEllipsisPart,
  PaginationFirst as PaginationFirstPart,
  PaginationItem as PaginationItemPart,
  PaginationLast as PaginationLastPart,
  PaginationLink as PaginationLinkPart,
  PaginationList as PaginationListPart,
  PaginationNext as PaginationNextPart,
  PaginationPrevious as PaginationPreviousPart,
  PaginationRoll,
  createPaginationController,
  paginationRange
} from "@/components/keyframery/primitives/pagination";
import { Speed } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
const pageBox = "relative inline-flex h-[var(--pagination-size,2rem)] min-w-[var(--pagination-size,2rem)] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-[var(--pagination-key-radius,9px)] px-2 text-[13px] leading-none font-medium text-[color:var(--pagination-ink,var(--muted-foreground))] tabular-nums whitespace-nowrap outline-none select-none [&_svg]:size-4 [&_svg]:shrink-0";
const press = "transition-[color,background-color,scale] duration-[calc(200ms*var(--kf-speed,1))] hover:text-[color:var(--pagination-selected-ink,var(--foreground))] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-muted motion-reduce:transition-none!";
const step = cn(
  pageBox,
  press,
  "hover:bg-foreground/[0.045] data-disabled:cursor-default data-disabled:opacity-40 data-disabled:hover:bg-transparent data-disabled:hover:text-[color:var(--pagination-ink,var(--muted-foreground))]"
);
function ChevronLeftIcon() {
  return <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9.5 3.5 5 8l4.5 4.5" />
    </svg>;
}
function ChevronRightIcon() {
  return <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6.5 3.5 11 8l-4.5 4.5" />
    </svg>;
}
function ChevronsLeftIcon() {
  return <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 3.5 3.5 8 8 12.5M12.5 3.5 8 8l4.5 4.5" />
    </svg>;
}
function ChevronsRightIcon() {
  return <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 3.5 12.5 8 8 12.5M3.5 3.5 8 8l-4.5 4.5" />
    </svg>;
}
function Pagination({ speed, className, ...props }) {
  return <Speed speed={speed}>
      <PaginationRoot className={withClass("flex w-fit", className)} {...props} />
    </Speed>;
}
function PaginationList({
  className,
  children,
  ...props
}) {
  return <PaginationListPart
    className={withClass(
      cn(
        "flex items-center gap-[var(--pagination-gap,0.125rem)] rounded-[var(--pagination-radius,12px)] bg-[var(--pagination-track,var(--muted))] p-1",
        "shadow-[inset_0_1px_2px_rgb(0_0_0/0.07),inset_0_0_0_1px_rgb(0_0_0/0.035)]",
        "dark:shadow-[inset_0_1px_2px_rgb(0_0_0/0.5),inset_0_0_0_1px_rgb(255_255_255/0.04)]",
        "before:rounded-[var(--pagination-key-radius,9px)] before:bg-[var(--pagination-key,var(--background))] before:shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_1px_rgb(0_0_0/0.05),0_3px_6px_-2px_rgb(0_0_0/0.1)]",
        "dark:before:bg-[var(--pagination-key,var(--accent))] dark:before:shadow-[0_0_0_1px_rgb(255_255_255/0.07),inset_0_1px_0_rgb(255_255_255/0.08),0_2px_6px_-1px_rgb(0_0_0/0.6)]"
      ),
      className
    )}
    {...props}
  >
      {children ?? (({ items }) => <>
            <PaginationItem>
              <PaginationPrevious />
            </PaginationItem>
            {items.map((item) => <PaginationItem key={item}>
                {typeof item === "number" ? <PaginationLink page={item} /> : <PaginationEllipsis />}
              </PaginationItem>)}
            <PaginationItem>
              <PaginationNext />
            </PaginationItem>
          </>)}
    </PaginationListPart>;
}
function PaginationItem({ className, ...props }) {
  return <PaginationItemPart className={withClass("flex", className)} {...props} />;
}
function PaginationLink({ className, ...props }) {
  return <PaginationLinkPart
    className={withClass(
      cn(
        pageBox,
        press,
        "data-current:text-[color:var(--pagination-selected-ink,var(--foreground))] data-current:cursor-default"
      ),
      className
    )}
    {...props}
  />;
}
function PaginationPrevious({
  className,
  children,
  ...props
}) {
  return <PaginationPreviousPart
    aria-label={children ? void 0 : "Previous page"}
    className={withClass(step, className)}
    {...props}
  >
      {children ?? <ChevronLeftIcon />}
    </PaginationPreviousPart>;
}
function PaginationNext({
  className,
  children,
  ...props
}) {
  return <PaginationNextPart
    aria-label={children ? void 0 : "Next page"}
    className={withClass(step, className)}
    {...props}
  >
      {children ?? <ChevronRightIcon />}
    </PaginationNextPart>;
}
function PaginationFirst({
  className,
  children,
  ...props
}) {
  return <PaginationFirstPart
    aria-label={children ? void 0 : "First page"}
    className={withClass(step, className)}
    {...props}
  >
      {children ?? <ChevronsLeftIcon />}
    </PaginationFirstPart>;
}
function PaginationLast({
  className,
  children,
  ...props
}) {
  return <PaginationLastPart
    aria-label={children ? void 0 : "Last page"}
    className={withClass(step, className)}
    {...props}
  >
      {children ?? <ChevronsRightIcon />}
    </PaginationLastPart>;
}
function PaginationEllipsis({
  className,
  children,
  ...props
}) {
  return <PaginationEllipsisPart
    className={withClass("inline-flex h-[var(--pagination-size,2rem)] w-6 items-center justify-center text-[color:color-mix(in_oklab,var(--pagination-ink,var(--muted-foreground))_70%,transparent)] select-none [&_svg]:size-4", className)}
    {...props}
  >
      {children ?? <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden>
          <circle cx="3.5" cy="8" r="1" />
          <circle cx="8" cy="8" r="1" />
          <circle cx="12.5" cy="8" r="1" />
        </svg>}
    </PaginationEllipsisPart>;
}
export {
  Pagination,
  PaginationEllipsis,
  PaginationFirst,
  PaginationItem,
  PaginationLast,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
  PaginationRoll,
  createPaginationController,
  paginationRange
};
