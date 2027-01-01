"use client";
export * from "@/components/keyframery/primitives/description-list";
import {
  DescriptionList as DescriptionListPrimitive,
  DescriptionListActions as DescriptionListActionsPrimitive,
  DescriptionListCopy as DescriptionListCopyPrimitive,
  DescriptionListDetails as DescriptionListDetailsPrimitive,
  DescriptionListItem as DescriptionListItemPrimitive,
  DescriptionListTerm as DescriptionListTermPrimitive,
  DescriptionListValue as DescriptionListValuePrimitive
} from "@/components/keyframery/primitives/description-list";
import { Speed } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function DescriptionList({ speed, className, ...props }) {
  return <Speed speed={speed}>
      <DescriptionListPrimitive
    className={withClass(
      cn(
        "@container/dl grid w-full min-w-0 text-[length:var(--description-list-font,13px)] leading-[1.45]",
        /* Grid: the given number of columns while each can be at least 11rem wide, fewer below that. */
        "data-[layout=grid]:gap-x-8 data-[layout=grid]:gap-y-1",
        "data-[layout=grid]:grid-cols-[repeat(auto-fill,minmax(max(11rem,calc((100%-(var(--description-list-columns,2)-1)*2rem)/var(--description-list-columns,2))),1fr))]"
      ),
      className
    )}
    {...props}
  />
    </Speed>;
}
function DescriptionListItem({ className, ...props }) {
  return <DescriptionListItemPrimitive
    className={withClass(
      cn(
        "flex min-w-0 flex-col gap-1 py-[var(--description-list-gap,0.75rem)]",
        /* Rows and stacked: hairlines between items. */
        "not-data-[layout=grid]:border-b not-data-[layout=grid]:border-[color:var(--description-list-rule,var(--border))] not-data-[layout=grid]:last:border-b-0",
        /* Rows: a fixed label column once there is room. */
        "@md/dl:data-[layout=rows]:grid @md/dl:data-[layout=rows]:grid-cols-[var(--description-list-label,10rem)_minmax(0,1fr)] @md/dl:data-[layout=rows]:items-baseline @md/dl:data-[layout=rows]:gap-4"
      ),
      className
    )}
    {...props}
  />;
}
function DescriptionListTerm({ className, ...props }) {
  return <DescriptionListTermPrimitive
    className={withClass("text-[12px] leading-[1.45] font-medium text-[color:var(--description-list-term,var(--muted-foreground))]", className)}
    {...props}
  />;
}
function DescriptionListDetails({ className, ...props }) {
  return <DescriptionListDetailsPrimitive
    className={withClass(
      "flex min-h-7 min-w-0 items-center gap-2 text-[color:var(--description-list-ink,var(--foreground))] tabular-nums",
      className
    )}
    {...props}
  />;
}
function DescriptionListValue({ className, ...props }) {
  return <DescriptionListValuePrimitive
    className={withClass("min-w-0 flex-1 [overflow-wrap:anywhere] data-truncate:truncate", className)}
    {...props}
  />;
}
function DescriptionListActions({ className, ...props }) {
  return <DescriptionListActionsPrimitive
    className={withClass("-my-1 ml-auto flex shrink-0 items-center gap-1", className)}
    {...props}
  />;
}
function DescriptionListCopy({ className, ...props }) {
  return <DescriptionListCopyPrimitive
    className={withClass(
      cn(
        "grid size-7 shrink-0 cursor-pointer place-items-center rounded-[7px] text-muted-foreground outline-none",
        "hover:bg-[color-mix(in_oklab,var(--foreground)_6%,transparent)] hover:text-foreground",
        "focus-visible:ring-2 focus-visible:ring-ring",
        "data-copied:text-[oklch(0.62_0.16_150)] data-copied:hover:text-[oklch(0.62_0.16_150)]"
      ),
      className
    )}
    {...props}
  />;
}
export {
  DescriptionList,
  DescriptionListActions,
  DescriptionListCopy,
  DescriptionListDetails,
  DescriptionListItem,
  DescriptionListTerm,
  DescriptionListValue
};
