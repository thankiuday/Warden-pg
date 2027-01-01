"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/keyframery/breadcrumb";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandList,
  CommandSearch,
} from "@/components/keyframery/command";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuItemIcon,
  MenuItemIndicator,
  MenuSeparator,
  MenuTrigger,
} from "@/components/keyframery/menu";
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaViewport,
} from "@/components/keyframery/scroll-area";
import { Separator } from "@/components/keyframery/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/keyframery/sidebar";
import { Toggle } from "@/components/keyframery/toggle";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  CheckCheck,
  ChevronsUpDown,
  Command as CommandIcon,
  CreditCard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  UserCircle,
} from "lucide-react";
import { WardooAiSheet } from "@/components/features/WardooAiSheet.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast, useUIPreferences } from "@/components/ui/ClientProviders.jsx";
import {
  AppAvatar,
  AppDrawer,
  AppSegmentedControl,
  AppTooltip,
  BottomSheet,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  getActiveRouteMeta,
  getAllQuickJumpItems,
  NAV_CONFIG,
} from "@/config/navigation.js";
import { formatDateTimeIST } from "@/lib/clientFormat.js";

const AppShellContext = createContext({
  user: null,
  role: "TENANT",
  navBadges: { pendingClaims: 0, openTickets: 0, flaggedMeters: 0 },
  features: { wardooAiEnabled: false },
  unreadCount: 0,
  logout: async () => {},
  openQuickJump: () => {},
  openNotifications: () => {},
  openWardooAi: () => {},
  setDynamicTitle: () => {},
  refreshSession: async () => {},
});

export function useAppShell() {
  return useContext(AppShellContext);
}

const DEFAULT_BADGES = { pendingClaims: 0, openTickets: 0, flaggedMeters: 0 };

function formatBadgeCount(count) {
  const n = Number(count || 0);
  if (n <= 0) return null;
  return n > 99 ? "99+" : String(n);
}

export function AppShell({ children, expectedRole }) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const densityPref = useUIPreferences();

  const [user, setUser] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [navBadges, setNavBadges] = useState(DEFAULT_BADGES);
  const [features, setFeatures] = useState({ wardooAiEnabled: false });
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifFilter, setNotifFilter] = useState("ALL");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [wardooOpen, setWardooOpen] = useState(false);
  const [dynamicTitle, setDynamicTitle] = useState("");

  useShortcut("mod+k", () => setCommandOpen((v) => !v), {
    description: "Open Quick Navigation",
  });

  const prevUnreadRef = useRef(null);

  // Clear any custom page title when navigating to a new route
  useEffect(() => {
    setDynamicTitle("");
  }, [pathname]);

  const loadSession = useCallback(async () => {
    try {
      const data = await apiFetch("/api/auth/me");
      if (data?.user) {
        setUser(data.user);
        const count = data.unreadNotifications || 0;
        setUnreadCount(count);
        prevUnreadRef.current = count;
        if (data.navBadges) {
          setNavBadges({
            pendingClaims: data.navBadges.pendingClaims || 0,
            openTickets: data.navBadges.openTickets || 0,
            flaggedMeters: data.navBadges.flaggedMeters || 0,
          });
        }
        if (data.features) {
          setFeatures({
            wardooAiEnabled: Boolean(data.features.wardooAiEnabled),
          });
        }
      }
    } catch {
      // Handled by apiFetch 401 redirect
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // Refresh live counts on route transitions so badges reflect recent actions
  const firstPathRef = useRef(true);
  useEffect(() => {
    if (firstPathRef.current) {
      firstPathRef.current = false;
      return;
    }
    loadSession();
  }, [pathname, loadSession]);

  // Live toast notification polling when new notifications arrive
  useEffect(() => {
    const checkNewNotifications = async () => {
      try {
        const res = await apiFetch("/api/notifications?unreadOnly=true");
        const nextCount = res?.unreadCount || 0;
        if (
          prevUnreadRef.current !== null &&
          nextCount > prevUnreadRef.current &&
          res?.notifications?.[0]
        ) {
          const latest = res.notifications[0];
          showToast(latest.title, "info", { description: latest.message });
        }
        prevUnreadRef.current = nextCount;
        setUnreadCount(nextCount);
      } catch {
        // Silent background check
      }
    };

    const interval = setInterval(checkNewNotifications, 45000);
    window.addEventListener("focus", checkNewNotifications);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", checkNewNotifications);
    };
  }, [showToast]);

  const loadNotifications = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (notifFilter !== "ALL") params.set("category", notifFilter);
      if (unreadOnly) params.set("unreadOnly", "true");
      const q = params.toString() ? `?${params.toString()}` : "";
      const data = await apiFetch(`/api/notifications${q}`);
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (err) {
      showToast(err.message, "error");
    }
  }, [notifFilter, unreadOnly, showToast]);

  useEffect(() => {
    if (notifOpen) loadNotifications();
  }, [notifOpen, loadNotifications]);

  const handleMarkAllRead = async () => {
    try {
      await apiFetch("/api/notifications", {
        method: "PATCH",
        body: { markAll: true },
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      showToast("All notifications marked read");
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      try {
        window.sessionStorage?.clear();
      } catch {
        // ignore
      }
      try {
        const keepKeys = new Set(["warden-pg-density", "warden-pg-install-dismissed"]);
        for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
          const k = window.localStorage.key(i);
          if (k && !keepKeys.has(k)) window.localStorage.removeItem(k);
        }
      } catch {
        // ignore
      }
      try {
        navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_USER_CACHES" });
        if ("caches" in window) {
          const keys = await window.caches.keys();
          await Promise.all(
            keys
              .filter((k) => !k.startsWith("warden-pg-shell-"))
              .map((k) => window.caches.delete(k))
          );
        }
      } catch {
        // ignore
      }
      router.replace("/login");
    }
  }, [router, showToast]);

  const role = user?.role || expectedRole || "TENANT";
  const showWardooFab = role === "TENANT" && Boolean(features?.wardooAiEnabled);

  // Signal UIProvider toast region to float above the Wardoo AI button when visible
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    if (showWardooFab && !wardooOpen) {
      document.documentElement.setAttribute("data-wardoo-fab", "true");
    } else {
      document.documentElement.removeAttribute("data-wardoo-fab");
    }
    return () => {
      document.documentElement.removeAttribute("data-wardoo-fab");
    };
  }, [showWardooFab, wardooOpen]);

  const nav = NAV_CONFIG[role] || NAV_CONFIG.TENANT;
  const routeMeta = useMemo(() => getActiveRouteMeta(role, pathname), [role, pathname]);
  const quickJumpItems = useMemo(() => getAllQuickJumpItems(role), [role]);

  const isSidebarItemActive = (href) => {
    if (href === "/tenant" || href === "/warden" || href === "/owner") {
      return pathname === href;
    }
    return pathname.startsWith(href);
  };

  const isTabActive = (tab) => (tab.match ? tab.match(pathname) : isSidebarItemActive(tab.href));

  const resolvedTitle = dynamicTitle || routeMeta.title;
  const showMobileBack = Boolean(routeMeta.backHref) && !routeMeta.isRoot;
  const bottomColClass = nav.bottomTabs.length === 5 ? "grid-cols-5" : "grid-cols-4";
  const isCompact = densityPref?.value === "compact";

  const handleAccountMenuAction = (action) => {
    if (action === "profile") {
      router.push(
        role === "TENANT"
          ? "/tenant/profile"
          : role === "OWNER"
            ? "/owner/settings"
            : "/warden/more"
      );
    } else if (action === "quick-jump") {
      setCommandOpen(true);
    } else if (action === "density") {
      densityPref?.set(isCompact ? "comfortable" : "compact");
    } else if (action === "logout") {
      handleLogout();
    }
  };

  const shellContextValue = useMemo(
    () => ({
      user,
      role,
      navBadges,
      features,
      unreadCount,
      logout: handleLogout,
      openQuickJump: () => setCommandOpen(true),
      openNotifications: () => setNotifOpen(true),
      openWardooAi: () => setWardooOpen(true),
      setDynamicTitle,
      refreshSession: loadSession,
    }),
    [user, role, navBadges, features, unreadCount, handleLogout, loadSession]
  );

  return (
    <AppShellContext.Provider value={shellContextValue}>
      <SidebarProvider className="min-h-screen w-full max-w-full bg-background">
        {/* Desktop Collapsible Sidebar (matches mobile IA groups) */}
        <Sidebar collapsible="icon" className="hidden lg:flex">
          <SidebarHeader className="h-14 border-b border-border/60 px-3">
            <Link
              href={nav.homeHref}
              className="flex min-w-0 items-center gap-2.5 overflow-hidden"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
                <Building2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 group-data-[collapsible=icon]/sidebar:hidden">
                <div className="truncate font-display text-sm font-bold text-foreground">
                  Warden PG
                </div>
                <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {role} Portal
                </div>
              </div>
            </Link>
          </SidebarHeader>

          <SidebarContent>
            {nav.sidebarGroups.map((group) => (
              <SidebarGroup
                key={group.label}
                collapsible={nav.sidebarGroups.length > 1}
                {...(nav.sidebarGroups.length > 1 ? { defaultOpen: true } : {})}
              >
                {nav.sidebarGroups.length > 1 && (
                  <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                )}
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isSidebarItemActive(item.href);
                      const badge = item.badgeKey
                        ? formatBadgeCount(navBadges[item.badgeKey])
                        : null;
                      return (
                        <SidebarMenuItem key={item.href}>
                          <SidebarMenuButton
                            isActive={active}
                            tooltip={item.label}
                            render={<Link href={item.href} />}
                          >
                            <Icon aria-hidden="true" />
                            <SidebarLabel className="flex-1 truncate">{item.label}</SidebarLabel>
                            {badge && (
                              <span
                                aria-label={`${badge} pending`}
                                className="tabular-nums ml-auto inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-danger/12 px-1.5 text-[10px] font-bold text-danger group-data-[collapsible=icon]/sidebar:hidden"
                              >
                                {badge}
                              </span>
                            )}
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </SidebarContent>

          <SidebarFooter className="border-t border-border/60 p-2.5">
            <Menu onAction={handleAccountMenuAction}>
              <MenuTrigger
                aria-label="Open account menu"
                className="flex h-auto w-full items-center gap-2.5 rounded-xl bg-background/80 p-2 text-left ring-1 ring-border/70 shadow-none hover:bg-muted group-data-[collapsible=icon]/sidebar:justify-center group-data-[collapsible=icon]/sidebar:p-1.5"
              >
                <AppAvatar
                  name={user?.name || "U"}
                  src={user?.profilePhotoUrl}
                  sizeClass="h-8 w-8 shrink-0"
                />
                <div className="min-w-0 flex-1 group-data-[collapsible=icon]/sidebar:hidden">
                  <div className="truncate text-xs font-semibold text-foreground">
                    {user?.name || "Account"}
                  </div>
                  <div className="tabular-nums truncate text-[11px] font-normal text-muted-foreground">
                    {user?.role === "TENANT" && user?.roomNumber
                      ? `Room ${user.roomNumber} · Bed ${user.bedNumber}${
                          user.roomType ? ` · ${user.roomType === "AC" ? "AC" : "Non-AC"}` : ""
                        }`
                      : user?.phone || role}
                  </div>
                </div>
                <ChevronsUpDown
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-data-[collapsible=icon]/sidebar:hidden"
                  aria-hidden="true"
                />
              </MenuTrigger>
              <MenuContent sideOffset={8} className="w-56">
                <MenuItem value="profile">
                  <MenuItemIcon>
                    {role === "OWNER" ? <Settings aria-hidden="true" /> : <UserCircle aria-hidden="true" />}
                  </MenuItemIcon>
                  {role === "TENANT"
                    ? "Profile & KYC"
                    : role === "OWNER"
                      ? "PG Settings"
                      : "More & Staff"}
                </MenuItem>
                <MenuItem value="quick-jump">
                  <MenuItemIcon>
                    <CommandIcon aria-hidden="true" />
                  </MenuItemIcon>
                  Quick Jump (⌘K)
                </MenuItem>
                <MenuCheckboxItem value="density" checked={isCompact}>
                  Compact Density
                  <MenuItemIndicator />
                </MenuCheckboxItem>
                <MenuSeparator />
                <MenuItem value="logout" destructive>
                  <MenuItemIcon>
                    <LogOut aria-hidden="true" />
                  </MenuItemIcon>
                  Log out
                </MenuItem>
              </MenuContent>
            </Menu>
          </SidebarFooter>
        </Sidebar>

        {/* Main Content Shell */}
        <SidebarInset
          className={`w-full min-w-0 overflow-x-clip bg-background ${
            showWardooFab
              ? "pb-[calc(9rem+env(safe-area-inset-bottom))] lg:pb-24"
              : "pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8"
          }`}
        >
          {/* Unified App Header (Swiggy / Zomato style on mobile, Breadcrumb bar on desktop) */}
          <header className="sticky top-0 z-20 flex h-14 w-full min-w-0 items-center justify-between gap-2.5 border-b border-border/80 bg-surface/92 px-3.5 backdrop-blur-md sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {/* Desktop sidebar collapse trigger */}
              <div className="hidden items-center gap-2 lg:flex">
                <SidebarTrigger aria-label="Toggle sidebar" />
                <Separator orientation="vertical" className="h-4" />
              </div>

              {/* Desktop Dynamic Breadcrumb */}
              <div className="hidden min-w-0 lg:block">
                <Breadcrumb>
                  <BreadcrumbList>
                    <BreadcrumbItem>
                      <BreadcrumbLink render={<Link href={nav.homeHref} />}>
                        {nav.homeLabel}
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    {routeMeta.breadcrumbs.map((crumb, idx) => {
                      const isLast = idx === routeMeta.breadcrumbs.length - 1;
                      const label = isLast && dynamicTitle ? dynamicTitle : crumb.label;
                      return (
                        <span key={crumb.href} className="inline-flex items-center gap-1.5">
                          <BreadcrumbSeparator />
                          <BreadcrumbItem>
                            {isLast ? (
                              <BreadcrumbPage className="max-w-[280px] truncate">
                                {label}
                              </BreadcrumbPage>
                            ) : (
                              <BreadcrumbLink render={<Link href={crumb.href} />}>
                                {label}
                              </BreadcrumbLink>
                            )}
                          </BreadcrumbItem>
                        </span>
                      );
                    })}
                  </BreadcrumbList>
                </Breadcrumb>
              </div>

              {/* Mobile Header: Back arrow on sub-pages, Brand/Room context on Home, crisp Title on tab roots */}
              <div className="flex min-w-0 flex-1 items-center gap-2 lg:hidden">
                {showMobileBack ? (
                  <>
                    <Link
                      href={routeMeta.backHref}
                      aria-label={`Back to ${routeMeta.parentLabel || "previous screen"}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-foreground transition hover:bg-muted active:scale-95"
                    >
                      <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </Link>
                    <div className="min-w-0">
                      <span className="block truncate font-display text-base font-bold text-foreground">
                        {resolvedTitle}
                      </span>
                    </div>
                  </>
                ) : routeMeta.isHomeRoute ? (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
                      <Building2 className="h-4.5 w-4.5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <span className="block truncate font-display text-sm font-bold leading-tight text-foreground">
                        {user?.role === "TENANT" && user?.roomNumber
                          ? `Room ${user.roomNumber} · Bed ${user.bedNumber}`
                          : "Warden PG"}
                      </span>
                      <p className="truncate text-[11px] font-medium leading-tight text-muted-foreground">
                        {user?.role === "TENANT" && user?.roomNumber
                          ? `${user.roomType === "AC" ? "AC Room" : "Non-AC Room"}${user.name ? ` · ${user.name.split(" ")[0]}` : ""}`
                          : `${role.charAt(0)}${role.slice(1).toLowerCase()} Console`}
                      </p>
                    </div>
                  </div>
                ) : (
                  <span className="block truncate font-display text-lg font-bold tracking-tight text-foreground">
                    {resolvedTitle}
                  </span>
                )}
              </div>
            </div>

            {/* Right Header Actions */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <AppTooltip label="Quick Jump (Ctrl/⌘ + K)">
                <button
                  type="button"
                  aria-label="Quick navigation search"
                  onClick={() => setCommandOpen(true)}
                  className="hidden h-9 items-center gap-2 rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground sm:inline-flex"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Search</span>
                  <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-semibold">
                    ⌘K
                  </kbd>
                </button>
              </AppTooltip>

              <AppTooltip label="Notifications">
                <button
                  type="button"
                  aria-label="Open notifications"
                  onClick={() => setNotifOpen(true)}
                  className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-foreground transition hover:bg-muted active:scale-95 sm:h-9 sm:w-9"
                >
                  <Bell className="h-4.5 w-4.5 sm:h-4 sm:w-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="tabular-nums absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white shadow-sm ring-2 ring-surface">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
              </AppTooltip>

              {/* Mobile Avatar links to Account / More hub (no dead links) */}
              <Link
                href={nav.accountHref}
                aria-label={role === "TENANT" ? "Open Account" : "Open More Menu"}
                className="flex h-10 w-10 items-center justify-center rounded-xl transition hover:opacity-90 active:scale-95 lg:hidden"
              >
                <AppAvatar
                  name={user?.name || "U"}
                  src={user?.profilePhotoUrl}
                  sizeClass="h-8 w-8"
                />
              </Link>

              {/* Desktop Header Avatar opens clean Account menu */}
              <div className="hidden lg:block">
                <Menu onAction={handleAccountMenuAction}>
                  <MenuTrigger
                    aria-label="Account menu"
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-transparent p-0 shadow-none hover:bg-muted"
                  >
                    <AppAvatar
                      name={user?.name || "U"}
                      src={user?.profilePhotoUrl}
                      sizeClass="h-8 w-8"
                    />
                  </MenuTrigger>
                  <MenuContent sideOffset={8} className="w-56">
                    <div className="px-2.5 py-2">
                      <p className="truncate text-xs font-bold text-foreground">
                        {user?.name || "User"}
                      </p>
                      <p className="tabular-nums truncate text-[11px] text-muted-foreground">
                        {user?.phone || role}
                      </p>
                    </div>
                    <MenuSeparator />
                    <MenuItem value="profile">
                      <MenuItemIcon>
                        {role === "OWNER" ? (
                          <Settings aria-hidden="true" />
                        ) : (
                          <UserCircle aria-hidden="true" />
                        )}
                      </MenuItemIcon>
                      {role === "TENANT"
                        ? "Profile & KYC"
                        : role === "OWNER"
                          ? "PG Settings"
                          : "More & Staff"}
                    </MenuItem>
                    <MenuCheckboxItem value="density" checked={isCompact}>
                      <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Compact Density
                      <MenuItemIndicator />
                    </MenuCheckboxItem>
                    <MenuSeparator />
                    <MenuItem value="logout" destructive>
                      <MenuItemIcon>
                        <LogOut aria-hidden="true" />
                      </MenuItemIcon>
                      Log out
                    </MenuItem>
                  </MenuContent>
                </Menu>
              </div>
            </div>
          </header>

          {/* Main Content Area */}
          <main className="mx-auto w-full min-w-0 max-w-6xl px-3.5 py-4 sm:px-6 sm:py-6">
            {children}
          </main>
        </SidebarInset>

        {/* Native-Style Mobile Bottom Navigation (4 or 5 tabs, zero hamburger drawer) */}
        <nav
          aria-label="Bottom Navigation"
          className={`fixed inset-x-0 bottom-0 z-30 grid ${bottomColClass} border-t border-border/90 bg-surface/96 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.05)] backdrop-blur-lg lg:hidden`}
        >
          {nav.bottomTabs.map((tab) => {
            const Icon = tab.icon;
            const active = isTabActive(tab);
            const badge = tab.badgeKey ? formatBadgeCount(navBadges[tab.badgeKey]) : null;
            const showDot =
              !badge && tab.badgeDotKey && Number(navBadges[tab.badgeDotKey] || 0) > 0;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[60px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold transition-colors active:scale-95 ${
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {active && (
                  <span className="absolute top-0 h-[2.5px] w-9 rounded-full bg-primary" />
                )}
                <span className="relative flex h-6 w-10 items-center justify-center rounded-full transition-colors">
                  <span
                    className={`absolute inset-0 rounded-full transition-opacity ${
                      active ? "bg-primary-soft opacity-100" : "opacity-0"
                    }`}
                  />
                  <Icon
                    className={`relative h-[19px] w-[19px] ${active ? "stroke-[2.25]" : "stroke-[1.9]"}`}
                    aria-hidden="true"
                  />
                  {badge && (
                    <span className="tabular-nums absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-danger px-1 text-[9px] font-bold leading-none text-white ring-2 ring-surface">
                      {badge}
                    </span>
                  )}
                  {showDot && (
                    <span
                      aria-label="Action needed"
                      className="absolute right-0.5 top-0 h-2 w-2 rounded-full bg-danger ring-2 ring-surface"
                    />
                  )}
                </span>
                <span className="max-w-full truncate leading-tight">{tab.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Notification Center Drawer */}
        <AppDrawer
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          side="right"
          title="Notifications"
          subtitle={unreadCount > 0 ? `${unreadCount} unread updates` : "All caught up"}
          headerExtra={
            unreadCount > 0 ? (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/15 sm:min-h-[36px]"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Mark all read
              </button>
            ) : null
          }
        >
          <div className="space-y-3 border-b border-border bg-surface px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">Filter notifications</span>
              <Toggle
                size="sm"
                pressed={unreadOnly}
                onPressedChange={setUnreadOnly}
                className="min-h-[44px] rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-foreground data-pressed:border-primary data-pressed:bg-primary-soft data-pressed:text-primary sm:min-h-[36px]"
              >
                Unread only
              </Toggle>
            </div>
            <AppSegmentedControl
              ariaLabel="Notification Category"
              value={notifFilter}
              onValueChange={(v) => setNotifFilter(v || "ALL")}
              options={[
                { value: "ALL", label: "All" },
                { value: "PAYMENT", label: "Payments" },
                { value: "REMINDER", label: "Reminders" },
                { value: "COMPLAINT", label: "Tickets" },
                { value: "ANNOUNCEMENT", label: "Notices" },
              ]}
            />
          </div>

          <ScrollArea className="min-h-0 flex-1 bg-background/60">
            <ScrollAreaViewport className="h-full p-4">
              <ScrollAreaContent className="space-y-3">
                {notifications.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-4 py-12 text-center">
                    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                      <Bell className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="font-display text-sm font-bold text-foreground">
                      No notifications here
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {unreadOnly
                        ? "You have no unread notifications in this category."
                        : "Updates about rent, tickets, and PG notices will appear here."}
                    </p>
                  </div>
                ) : (
                  notifications.map((n) => {
                    const CatIcon =
                      n.category === "PAYMENT"
                        ? CreditCard
                        : n.category === "COMPLAINT"
                          ? LifeBuoy
                          : n.category === "ANNOUNCEMENT"
                            ? Megaphone
                            : Bell;
                    return (
                      <div
                        key={n._id}
                        className={`rounded-2xl border p-4 shadow-card transition ${
                          n.isRead
                            ? "border-border bg-surface"
                            : "border-primary/25 bg-primary-soft/25"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              n.isRead
                                ? "bg-muted text-muted-foreground"
                                : "bg-primary text-white shadow-xs"
                            }`}
                          >
                            <CatIcon className="h-4 w-4" aria-hidden="true" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                {!n.isRead && (
                                  <span
                                    aria-label="Unread"
                                    className="h-2 w-2 shrink-0 rounded-full bg-primary"
                                  />
                                )}
                                <span className="truncate font-display text-sm font-bold text-foreground">
                                  {n.title}
                                </span>
                              </div>
                              <StatusPill status={n.category} className="shrink-0" />
                            </div>
                            <p className="text-xs leading-relaxed text-muted-foreground">
                              {n.message}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <span className="tabular-nums text-[11px] font-medium text-muted-foreground">
                                {formatDateTimeIST(n.createdAt)}
                              </span>
                              {n.actionUrl && (
                                <Link
                                  href={n.actionUrl}
                                  onClick={() => setNotifOpen(false)}
                                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:bg-primary-hover sm:min-h-[36px]"
                                >
                                  <span>View Details</span>
                                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </ScrollAreaContent>
            </ScrollAreaViewport>
          </ScrollArea>
        </AppDrawer>

        {/* Global Command Palette (Keyframery Command) */}
        <BottomSheet
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          title="Quick Jump"
          subtitle="Navigate directly to any section"
        >
          <Command
            onAction={(href) => {
              setCommandOpen(false);
              if (href === "__logout") {
                handleLogout();
              } else {
                router.push(href);
              }
            }}
            className="border border-border shadow-none"
          >
            <CommandSearch>
              <Search className="h-4 w-4" aria-hidden="true" />
              <CommandInput
                aria-label="Search screens"
                placeholder="Type a page or action…"
              />
            </CommandSearch>
            <CommandEmpty>No matching pages found.</CommandEmpty>
            <CommandList className="max-h-72">
              <CommandGroup>
                <CommandGroupLabel>Pages</CommandGroupLabel>
                {quickJumpItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <CommandItem
                      key={item.href}
                      value={item.href}
                      keywords={[item.label, item.group]}
                    >
                      <CommandItemIcon>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </CommandItemIcon>
                      <span>{item.label}</span>
                    </CommandItem>
                  );
                })}
                <CommandItem
                  value="__logout"
                  keywords={["sign out", "logout"]}
                  className="text-danger"
                >
                  <CommandItemIcon>
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                  </CommandItemIcon>
                  <span>Log out</span>
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </BottomSheet>

        {/* Persistent Wardoo AI Floating Button & Shared Sheet (Tenant-only, hidden if unconfigured) */}
        {showWardooFab && (
          <>
            {!wardooOpen && (
              <button
                type="button"
                aria-label="Open Wardoo AI"
                onClick={() => setWardooOpen(true)}
                className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary-hover text-primary-foreground shadow-elevated ring-2 ring-surface/90 transition hover:scale-105 hover:shadow-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/40 active:scale-95 lg:bottom-6 lg:right-6 lg:h-12 lg:w-auto lg:gap-2 lg:px-4"
              >
                <Sparkles className="h-6 w-6 lg:h-4.5 lg:w-4.5" aria-hidden="true" />
                <span className="hidden font-display text-sm font-semibold lg:inline">
                  Wardoo AI
                </span>
              </button>
            )}
            <WardooAiSheet open={wardooOpen} onClose={() => setWardooOpen(false)} />
          </>
        )}
      </SidebarProvider>
    </AppShellContext.Provider>
  );
}
