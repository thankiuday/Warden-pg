import { bindLayer, createChange, definePrimitive } from "@ui-sdk/core";
const on = (value) => value ? "" : void 0;
const shellAttrs = (state) => ({
  "data-collapsed": on(!state.isMobile && state.collapsed),
  "data-mobile": on(state.isMobile),
  "data-open": on(state.isMobile && state.openMobile)
});
const sidebar = definePrimitive({
  name: "sidebar",
  options: {
    collapsed: "boolean",
    defaultCollapsed: "boolean",
    onCollapsedChange: "callback",
    openMobile: "boolean",
    defaultOpenMobile: "boolean",
    onOpenMobileChange: "callback",
    mobileBreakpoint: "number"
  },
  controlled: ["collapsed", "openMobile"],
  state: (options) => ({
    collapsed: options.collapsed ?? options.defaultCollapsed ?? false,
    openMobile: options.openMobile ?? options.defaultOpenMobile ?? false,
    isMobile: false,
    ready: false
  }),
  sync: (options) => ({
    ...options.collapsed === void 0 ? {} : { collapsed: options.collapsed },
    ...options.openMobile === void 0 ? {} : { openMobile: options.openMobile }
  }),
  api: (context) => {
    const change = createChange(context);
    let remeasure;
    let width = context.options().mobileBreakpoint;
    context.onOptions((options) => {
      if (options.mobileBreakpoint === width) return;
      width = options.mobileBreakpoint;
      remeasure?.();
    });
    const pageTrigger = () => {
      const shell = context.element("provider");
      const aside = context.element("root");
      if (!shell) return void 0;
      return [...shell.querySelectorAll('[data-slot="sidebar-trigger"]')].find((el) => !aside?.contains(el));
    };
    const setOpenMobile = (open, details = {}) => {
      const aside = context.element("root");
      const focusInside = !open && !!aside && typeof document !== "undefined" && aside.contains(document.activeElement);
      const changed = change("openMobile", open, { reason: details.reason ?? "imperative", event: details.event });
      if (changed && focusInside) pageTrigger()?.focus({ preventScroll: true });
      return changed;
    };
    const setCollapsed = (collapsed, details = {}) => change("collapsed", collapsed, { reason: details.reason ?? "imperative", event: details.event });
    return {
      /** Narrows the sidebar to the rail, or widens it. */
      setCollapsed,
      /** Opens or closes the sheet on a narrow shell. */
      setOpenMobile,
      /** Narrows or widens the sidebar; on a narrow shell, opens or closes the sheet. */
      toggle(event) {
        const { isMobile, openMobile, collapsed } = context.store.get();
        const reason = event ? "trigger-press" : "imperative";
        return isMobile ? setOpenMobile(!openMobile, { reason, event }) : setCollapsed(!collapsed, { reason, event });
      },
      /** What choosing an item does: on a narrow shell it closes the sheet over the page. */
      choose(event) {
        if (context.store.get().isMobile) setOpenMobile(false, { reason: "item-press", event });
      },
      /** Follows the provider's width. Returns the function that stops. */
      watch(el) {
        const measure = () => {
          const narrow = el.clientWidth < (context.options().mobileBreakpoint ?? 640);
          if (narrow === context.store.get().isMobile) return;
          context.store.set({ isMobile: narrow });
          if (!narrow && context.store.get().openMobile) setOpenMobile(false, { reason: "breakpoint" });
        };
        remeasure = measure;
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => {
          observer.disconnect();
          if (remeasure === measure) remeasure = void 0;
        };
      },
      /** While the sheet is open, makes it a layer: Escape and a press outside close it. */
      sheet(el) {
        let unbind;
        const update = () => {
          const { isMobile, openMobile } = context.store.get();
          const open = isMobile && openMobile;
          if (open && !unbind)
            unbind = bindLayer(el, {
              /* A trigger in the page toggles the sheet itself; a press on it isn't "outside". */
              contains: (target) => target instanceof Element && !!target.closest('[data-slot="sidebar-trigger"]') && !!context.element("provider")?.contains(target),
              onDismiss: (reason, event) => setOpenMobile(false, { reason, event })
            });
          else if (!open && unbind) {
            unbind();
            unbind = void 0;
          }
        };
        update();
        const stop = context.store.subscribe(update);
        return () => {
          stop();
          unbind?.();
        };
      },
      /** Lets the current page's key glide once the content has settled on the page. */
      settle() {
        const timer = setTimeout(() => context.store.set({ ready: true }), 60);
        return () => clearTimeout(timer);
      }
    };
  },
  slots: (slot) => ({
    /* The app shell: the sidebar and the page beside it. */
    provider: slot({
      state: (state) => ({ collapsed: state.collapsed, isMobile: state.isMobile, openMobile: state.openMobile }),
      attrs: shellAttrs,
      bind: (el, part) => part.api.watch(el)
    }),
    /* The sidebar itself. On a narrow shell, while the sheet is shut, nothing in it can be reached. */
    root: slot({
      state: (state) => ({ collapsed: !state.isMobile && state.collapsed, isMobile: state.isMobile, open: state.isMobile && state.openMobile }),
      attrs: (state, part) => ({
        id: `${part.id}-sidebar`,
        ...shellAttrs(state),
        inert: on(state.isMobile && !state.openMobile)
      }),
      bind: (el, part) => part.api.sheet(el)
    }),
    /* Behind the sheet. A press on it is a press outside the sheet, which closes it. */
    scrim: slot({
      present: (state) => state.isMobile,
      state: (state) => ({ open: state.openMobile }),
      attrs: (state) => ({ "aria-hidden": "true", "data-open": on(state.openMobile) })
    }),
    trigger: slot({
      state: (state) => ({ open: state.isMobile ? state.openMobile : !state.collapsed, isMobile: state.isMobile }),
      attrs: (state, part) => {
        const open = state.isMobile ? state.openMobile : !state.collapsed;
        return {
          type: "button",
          "aria-controls": `${part.id}-sidebar`,
          "aria-expanded": String(open),
          "aria-label": state.isMobile ? open ? "Close sidebar" : "Open sidebar" : open ? "Collapse sidebar" : "Expand sidebar",
          "data-open": on(open)
        };
      },
      press: ({ api }, event) => api.toggle(event)
    }),
    header: slot({}),
    footer: slot({}),
    /* Holds the groups. `data-ready` turns on the key's glide once the first layout has settled. */
    content: slot({
      state: (state) => ({ ready: state.ready }),
      attrs: (state) => ({ "data-ready": on(state.ready) }),
      bind: (_el, part) => part.api.settle()
    }),
    group: slot({}),
    "group-label": slot({}),
    "group-content": slot({}),
    menu: slot({}),
    "menu-item": slot({}),
    "menu-button": slot({
      props: { id: "id", isActive: "boolean", tooltip: "string", href: "string" },
      state: (state, part) => ({ active: !!part.props.isActive, collapsed: !state.isMobile && state.collapsed }),
      attrs: (state, part) => ({
        id: part.props.id,
        ...part.props.href === void 0 ? { type: "button" } : { href: part.props.href },
        "data-active": on(!!part.props.isActive),
        "aria-current": part.props.isActive ? "page" : void 0,
        title: !state.isMobile && state.collapsed ? part.props.tooltip : void 0
      }),
      press: ({ api }, event) => api.choose(event)
    }),
    /* The words of a menu button, which fold away on the rail. */
    label: slot({}),
    "menu-badge": slot({}),
    /* The page beside the sidebar. */
    inset: slot({})
  }),
  agent: { actions: ["toggle", "setCollapsed", "setOpenMobile"] }
});
export {
  sidebar
};
