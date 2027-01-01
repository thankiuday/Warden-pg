"use client";
export * from "@/components/keyframery/primitives/empty";
import {
  Empty as EmptyPrimitive,
  EmptyContent as EmptyContentPrimitive,
  EmptyDescription as EmptyDescriptionPrimitive,
  EmptyHeader as EmptyHeaderPrimitive,
  EmptyMedia as EmptyMediaPrimitive,
  EmptyTitle as EmptyTitlePrimitive
} from "@/components/keyframery/primitives/empty";
import { Speed } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(className, ...base) {
  return typeof className === "function" ? (state) => cn(...base, className(state)) : cn(...base, className);
}
function Empty({ speed, className, ...props }) {
  return <Speed speed={speed}>
      <EmptyPrimitive
    className={withClass(className, "flex min-w-0 flex-1 flex-col items-center justify-center gap-[var(--empty-gap,1.25rem)] rounded-[16px] p-[var(--empty-padding,2rem)] text-center text-balance")}
    {...props}
  />
    </Speed>;
}
function EmptyHeader({ className, ...props }) {
  return <EmptyHeaderPrimitive className={withClass(className, "flex max-w-[320px] flex-col items-center gap-1.5")} {...props} />;
}
function EmptyMedia({ className, variant = "default", ...props }) {
  return <EmptyMediaPrimitive
    variant={variant}
    className={withClass(
      className,
      "mb-2.5 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
      "data-[variant=icon]:size-[var(--empty-media-size,3rem)] data-[variant=icon]:rounded-[var(--empty-radius,13px)] data-[variant=icon]:bg-[var(--empty-face,var(--background))] data-[variant=icon]:text-[color:var(--empty-ink,var(--foreground))] data-[variant=icon]:[&_svg:not([class*='size-'])]:size-[22px]",
      "data-[variant=icon]:shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_1px_rgb(0_0_0/0.05),0_3px_6px_-2px_rgb(0_0_0/0.1)]",
      "dark:data-[variant=icon]:bg-[var(--empty-face,var(--accent))] dark:data-[variant=icon]:shadow-[0_0_0_1px_rgb(255_255_255/0.07),inset_0_1px_0_rgb(255_255_255/0.08),0_2px_6px_-1px_rgb(0_0_0/0.6)]"
    )}
    {...props}
  />;
}
function EmptyTitle({ className, ...props }) {
  return <EmptyTitlePrimitive className={withClass(className, "text-[length:var(--empty-font,15px)] leading-tight font-semibold tracking-tight")} {...props} />;
}
function EmptyDescription({ className, ...props }) {
  return <EmptyDescriptionPrimitive
    className={withClass(className, "text-[13px] leading-[1.55] text-[color:var(--empty-muted,var(--muted-foreground))] [&>a]:font-medium [&>a]:text-[color:var(--empty-ink,var(--foreground))] [&>a]:underline [&>a]:underline-offset-4")}
    {...props}
  />;
}
function EmptyContent({ className, ...props }) {
  return <EmptyContentPrimitive
    className={withClass(className, "flex w-full max-w-[320px] min-w-0 flex-wrap items-center justify-center gap-2 text-[13px]")}
    {...props}
  />;
}
export {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
};
