"use client";
export * from "@/components/keyframery/primitives/menu";
import {
  contextMenuMotion,
  Menu as MenuRoot,
  MenuCheckboxItem as MenuCheckboxItemPart,
  MenuContent as MenuContentPart,
  MenuContextTrigger as MenuContextTriggerPart,
  MenuGroup as MenuGroupPart,
  MenuGroupLabel as MenuGroupLabelPart,
  MenuItem as MenuItemPart,
  MenuItemIcon as MenuItemIconPart,
  MenuItemIndicator as MenuItemIndicatorPart,
  MenuRadioGroup as MenuRadioGroupPart,
  MenuRadioItem as MenuRadioItemPart,
  MenuSeparator as MenuSeparatorPart,
  MenuShortcut as MenuShortcutPart,
  MenuSub as MenuSubRoot,
  MenuSubContent as MenuSubContentPart,
  MenuSubTrigger as MenuSubTriggerPart,
  MenuTrigger as MenuTriggerPart
} from "@/components/keyframery/primitives/menu";
import * as React from "react";
import { mapChildren, Speed, useSpeedStyle } from "@/lib/keyframery";
import { cn } from "@/lib/utils";
function withClass(base, className) {
  return typeof className === "function" ? (state) => cn(base, className(state)) : cn(base, className);
}
const sheet = cn(
  "m-0 max-h-(--available-height) min-w-44 overflow-y-auto overscroll-contain border-0 p-1.5 outline-none",
  "rounded-[var(--menu-radius,14px)] bg-[var(--menu-surface,var(--popover))] text-[color:var(--menu-ink,var(--popover-foreground))]",
  "shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_6px_-2px_rgb(0_0_0/0.08),0_12px_32px_-8px_rgb(0_0_0/0.18)]",
  "dark:shadow-[0_0_0_1px_rgb(255_255_255/0.08),0_12px_32px_-8px_rgb(0_0_0/0.7)]",
  "before:rounded-[var(--menu-item-radius,8px)] before:bg-[var(--menu-highlight,var(--accent))]",
  "has-[[data-destructive][data-highlighted]]:before:bg-[color-mix(in_oklab,var(--menu-danger,var(--destructive))_10%,transparent)]",
  "has-[[data-disabled][data-highlighted]]:before:bg-[color-mix(in_oklab,var(--menu-highlight,var(--accent))_50%,transparent)]",
  /* As a sheet (presentation="sheet", or "auto" on small touch screens): UI SDK stretches it across
     the bottom of the screen, so it drops its own width, squares its bottom edge, leaves room for the
     home indicator and shows a grip. */
  "data-[presentation=sheet]:m-0 data-[presentation=sheet]:w-auto! data-[presentation=sheet]:min-w-0! data-[presentation=sheet]:max-w-none! data-[presentation=sheet]:rounded-b-none",
  "data-[presentation=sheet]:pt-6 data-[presentation=sheet]:pb-[calc(0.75rem+env(safe-area-inset-bottom))]",
  "data-[presentation=sheet]:after:pointer-events-none data-[presentation=sheet]:after:absolute data-[presentation=sheet]:after:top-2 data-[presentation=sheet]:after:left-1/2 data-[presentation=sheet]:after:h-1 data-[presentation=sheet]:after:w-9 data-[presentation=sheet]:after:-translate-x-1/2 data-[presentation=sheet]:after:rounded-full data-[presentation=sheet]:after:bg-foreground/15 data-[presentation=sheet]:after:content-['']"
);
const row = cn(
  "relative flex min-h-[var(--menu-row-height,2rem)] cursor-default items-center gap-2 rounded-[var(--menu-item-radius,8px)] px-2 py-1.5 text-[13px] leading-4 outline-none select-none",
  "data-highlighted:text-[color:var(--menu-ink,var(--accent-foreground))]",
  "data-disabled:text-muted-foreground/60 data-disabled:data-highlighted:text-muted-foreground/60",
  /* Rows without an icon keep the icon column when another row in the same menu has one. */
  "[[data-has-icons]>&:not([data-has-icon])]:ps-8 [[data-has-icons]>[role=group]>&:not([data-has-icon])]:ps-8"
);
const shortcut = "ms-auto ps-5 text-[12px] leading-4 tracking-[0.04em] text-muted-foreground";
function Chevron({ className }) {
  return <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    className={className}
  >
      <path d="m6 3.5 4.5 4.5L6 12.5" />
    </svg>;
}
function Check() {
  return <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    className="size-4"
  >
      <path d="m3.5 8.5 3 3 6-7" />
    </svg>;
}
const MenuSharedContext = React.createContext(null);
function useMenuPart(kind) {
  const shared = React.useContext(MenuSharedContext);
  const register = shared?.register;
  React.useLayoutEffect(() => register?.(kind), [register, kind]);
  return shared;
}
function Menu({ speed, children, presentation = "auto", ...props }) {
  const { items } = props;
  const [placed, setPlaced] = React.useState({ content: 0, trigger: 0, context: 0 });
  const register = React.useCallback((kind) => {
    setPlaced((now) => ({ ...now, [kind]: now[kind] + 1 }));
    return () => setPlaced((now) => ({ ...now, [kind]: now[kind] - 1 }));
  }, []);
  const fromPointer = placed.context > 0 && placed.trigger === 0;
  const shared = React.useMemo(() => ({ items, register, fromPointer }), [items, register, fromPointer]);
  const hasContent = placed.content > 0 || React.Children.toArray(children).some((child) => React.isValidElement(child) && child.type === MenuContent);
  return <Speed speed={speed}>
      <MenuSharedContext value={shared}>
        <MenuRoot presentation={presentation} {...props}>
          {children}
          {items && !hasContent ? <MenuSheet /> : null}
        </MenuRoot>
      </MenuSharedContext>
    </Speed>;
}
function MenuTrigger({
  className,
  ...props
}) {
  useMenuPart("trigger");
  return <MenuTriggerPart
    className={withClass(
      cn(
        "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        !props.render && [
          "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] bg-[var(--menu-trigger,var(--background))] px-3 text-[13px] leading-none font-medium whitespace-nowrap text-foreground select-none [&_svg]:size-4 [&_svg]:shrink-0",
          "shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_1px_rgb(0_0_0/0.05),0_3px_6px_-2px_rgb(0_0_0/0.1)]",
          "dark:bg-[var(--menu-trigger,var(--accent))] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.07),inset_0_1px_0_rgb(255_255_255/0.08),0_2px_6px_-1px_rgb(0_0_0/0.6)]",
          "hover:bg-[var(--menu-trigger,var(--muted))] data-open:bg-[var(--menu-trigger,var(--muted))] dark:hover:bg-[color-mix(in_oklab,var(--menu-trigger,var(--accent))_80%,transparent)] dark:data-open:bg-[color-mix(in_oklab,var(--menu-trigger,var(--accent))_80%,transparent)]",
          "active:shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_1px_1px_rgb(0_0_0/0.04)]",
          "dark:active:shadow-[0_0_0_1px_rgb(255_255_255/0.07),inset_0_1px_0_rgb(255_255_255/0.05),0_1px_2px_rgb(0_0_0/0.5)]",
          "data-disabled:cursor-not-allowed data-disabled:opacity-40 data-disabled:active:scale-100"
        ]
      ),
      className
    )}
    {...props}
  />;
}
function MenuContextTrigger({
  className,
  ...props
}) {
  useMenuPart("context");
  return <MenuContextTriggerPart
    className={withClass("outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background", className)}
    {...props}
  />;
}
function MenuSheet({
  className,
  sideOffset,
  style,
  children,
  ...props
}) {
  const shared = React.useContext(MenuSharedContext);
  const fromPointer = shared?.fromPointer ?? false;
  return <MenuContentPart
    sideOffset={sideOffset ?? (fromPointer ? 2 : 6)}
    className={withClass(
      cn(
        sheet,
        fromPointer && contextMenuMotion
      ),
      className
    )}
    {...props}
    style={useSpeedStyle(style)}
  >
      {children ?? (shared?.items ? <MenuItems items={shared.items} /> : void 0)}
    </MenuContentPart>;
}
function MenuContent(props) {
  useMenuPart("content");
  return <MenuSheet {...props} />;
}
function MenuItem({
  className,
  ...props
}) {
  return <MenuItemPart
    className={withClass(
      cn(
        row,
        "*:data-[slot=menu-shortcut]:ms-auto *:data-[slot=menu-shortcut]:ps-5 *:data-[slot=menu-shortcut]:text-[12px] *:data-[slot=menu-shortcut]:tracking-[0.04em] *:data-[slot=menu-shortcut]:text-muted-foreground",
        "data-destructive:text-[color:var(--menu-danger,var(--destructive))] data-destructive:data-highlighted:text-[color:var(--menu-danger,var(--destructive))]",
        "data-pending:cursor-progress data-pending:text-muted-foreground",
        "data-pending:after:ms-auto data-pending:after:size-3 data-pending:after:shrink-0 data-pending:after:animate-spin data-pending:after:rounded-full data-pending:after:border-[1.5px] data-pending:after:border-current data-pending:after:border-t-transparent motion-reduce:data-pending:after:animate-none!"
      ),
      className
    )}
    {...props}
  />;
}
function MenuShortcut({
  className,
  ...props
}) {
  return <MenuShortcutPart className={withClass(shortcut, className)} {...props} />;
}
function MenuCheckboxItem({
  className,
  ...props
}) {
  return <MenuCheckboxItemPart className={withClass(row, className)} {...props} />;
}
function MenuRadioGroup({
  className,
  ...props
}) {
  return <MenuRadioGroupPart className={className} {...props} />;
}
function MenuRadioItem({
  className,
  ...props
}) {
  return <MenuRadioItemPart className={withClass(row, className)} {...props} />;
}
function MenuItemIndicator({
  className,
  children,
  keepMounted = true,
  ...props
}) {
  return <MenuItemIndicatorPart
    keepMounted={keepMounted}
    className={withClass("order-last ms-auto flex size-4 shrink-0 items-center justify-center ps-0 [&>svg]:size-4", className)}
    {...props}
  >
      {children ?? <Check />}
    </MenuItemIndicatorPart>;
}
function MenuItemIcon({
  className,
  ...props
}) {
  return <MenuItemIconPart
    className={withClass(
      cn(
        "flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-4",
        "in-data-destructive:text-current in-data-highlighted:text-current",
        "rtl:data-mirror:-scale-x-100"
      ),
      className
    )}
    {...props}
  />;
}
function MenuGroup({
  className,
  ...props
}) {
  return <MenuGroupPart className={className} {...props} />;
}
function MenuGroupLabel({
  className,
  ...props
}) {
  return <MenuGroupLabelPart
    className={withClass(
      cn(
        "px-2 pt-1.5 pb-1 text-[11px] leading-4 font-medium text-muted-foreground select-none",
        /* Lines up with the item text when the rows carry icons. */
        "[[data-has-icons]>&]:ps-8 [[data-has-icons]>[role=group]>&]:ps-8"
      ),
      className
    )}
    {...props}
  />;
}
function MenuSeparator({
  className,
  ...props
}) {
  return <MenuSeparatorPart
    className={withClass("-mx-1.5 my-1.5 h-px bg-border", className)}
    {...props}
  />;
}
function MenuSub(props) {
  return <MenuSubRoot {...props} />;
}
function MenuSubTrigger({
  className,
  children,
  ...props
}) {
  return <MenuSubTriggerPart
    className={withClass(
      cn(
        row,
        "data-open:text-[color:var(--menu-ink,var(--accent-foreground))]"
      ),
      className
    )}
    {...props}
  >
      {mapChildren(children, (content) => <>
          {content}
          <Chevron className="ms-auto -me-0.5 size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
        </>)}
    </MenuSubTriggerPart>;
}
function MenuSubContent({
  className,
  sideOffset = 8,
  style,
  ...props
}) {
  return <MenuSubContentPart
    sideOffset={sideOffset}
    className={withClass(sheet, className)}
    {...props}
    style={useSpeedStyle(style)}
  />;
}
function MenuItems({ items }) {
  return items.map((entry, index) => {
    const item = typeof entry === "string" ? { value: entry, label: entry } : entry;
    if (!("type" in item) || item.type === void 0 || item.type === "item") {
      return <MenuItem
        key={item.value}
        value={item.value}
        disabled={item.disabled}
        shortcut={item.shortcut}
        closeOnSelect={item.closeOnSelect}
        destructive={item.destructive}
      >
          {item.label}
        </MenuItem>;
    }
    switch (item.type) {
      case "separator":
        return <MenuSeparator key={`separator-${index}`} />;
      case "group":
        return <MenuGroup key={`group-${index}`}>
            {item.label && <MenuGroupLabel>{item.label}</MenuGroupLabel>}
            <MenuItems items={item.items} />
          </MenuGroup>;
      case "checkbox":
        return <MenuCheckboxItem
          key={item.value}
          value={item.value}
          disabled={item.disabled}
          checked={item.checked}
          defaultChecked={item.defaultChecked}
          closeOnSelect={item.closeOnSelect}
        >
            {item.label}
            <MenuItemIndicator />
          </MenuCheckboxItem>;
      case "radio-group":
        return <MenuRadioGroup
          key={item.name}
          name={item.name}
          value={item.value}
          defaultValue={item.defaultValue}
        >
            {item.label && <MenuGroupLabel>{item.label}</MenuGroupLabel>}
            {item.items.map((radio) => <MenuRadioItem key={radio.value} value={radio.value} disabled={radio.disabled}>
                {radio.label}
                <MenuItemIndicator />
              </MenuRadioItem>)}
          </MenuRadioGroup>;
      case "submenu":
        return <MenuSub key={`submenu-${index}`}>
            <MenuSubTrigger disabled={item.disabled}>{item.label}</MenuSubTrigger>
            <MenuSubContent>
              <MenuItems items={item.items} />
            </MenuSubContent>
          </MenuSub>;
    }
  });
}
import { contextMenuMotion as contextMenuMotion2, createMenuController } from "@/components/keyframery/primitives/menu";
export {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemIcon,
  MenuItemIndicator,
  MenuItems,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
  contextMenuMotion2 as contextMenuMotion,
  createMenuController
};
