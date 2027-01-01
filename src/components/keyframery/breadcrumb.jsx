"use client";
export * from "@/components/keyframery/primitives/breadcrumb";
import {
  Breadcrumb as BreadcrumbPrimitive,
  BreadcrumbEllipsis as BreadcrumbEllipsisPrimitive,
  BreadcrumbItem as BreadcrumbItemPrimitive,
  BreadcrumbLink as BreadcrumbLinkPrimitive,
  BreadcrumbList as BreadcrumbListPrimitive,
  BreadcrumbPage as BreadcrumbPagePrimitive,
  BreadcrumbSeparator as BreadcrumbSeparatorPrimitive
} from "@/components/keyframery/primitives/breadcrumb";
import { Speed } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
function Breadcrumb({ speed, ...props }) {
  return <Speed speed={speed}>
      <BreadcrumbPrimitive {...props} />
    </Speed>;
}
function BreadcrumbList({ className, ...props }) {
  return <BreadcrumbListPrimitive
    className={withClass("flex min-w-0 flex-wrap items-center gap-[var(--breadcrumb-gap,0.25rem)] text-[length:var(--breadcrumb-font,13px)] leading-5 break-words text-[color:var(--breadcrumb-ink,var(--muted-foreground))]", className)}
    {...props}
  />;
}
function BreadcrumbItem({ className, ...props }) {
  return <BreadcrumbItemPrimitive className={withClass("inline-flex min-w-0 items-center gap-[var(--breadcrumb-item-gap,0.375rem)]", className)} {...props} />;
}
function BreadcrumbLink({ className, ...props }) {
  return <BreadcrumbLinkPrimitive
    className={withClass(
      cn(
        "inline-flex items-center gap-[var(--breadcrumb-item-gap,0.375rem)] rounded-[var(--breadcrumb-radius,4px)] outline-none hover:text-[color:var(--breadcrumb-current,var(--foreground))] focus-visible:text-[color:var(--breadcrumb-current,var(--foreground))] [&_svg]:size-[var(--breadcrumb-icon-size,0.875rem)] [&_svg]:shrink-0",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      ),
      className
    )}
    {...props}
  />;
}
function BreadcrumbPage({ className, ...props }) {
  return <BreadcrumbPagePrimitive
    className={withClass("inline-flex items-center gap-[var(--breadcrumb-item-gap,0.375rem)] font-medium text-[color:var(--breadcrumb-current,var(--foreground))] [&_svg]:size-[var(--breadcrumb-icon-size,0.875rem)] [&_svg]:shrink-0", className)}
    {...props}
  />;
}
function BreadcrumbSeparator({ className, ...props }) {
  return <BreadcrumbSeparatorPrimitive
    className={withClass("inline-flex text-[color:var(--breadcrumb-separator,color-mix(in_oklab,var(--muted-foreground)_60%,transparent))] [&>svg]:size-[var(--breadcrumb-icon-size,0.875rem)]", className)}
    {...props}
  />;
}
function BreadcrumbEllipsis({ className, ...props }) {
  return <BreadcrumbEllipsisPrimitive
    className={withClass("flex size-6 items-center justify-center [&>svg]:size-4", className)}
    {...props}
  />;
}
export {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
};
