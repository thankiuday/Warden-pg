"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  ArrowRight,
  Bell,
  Building2,
  CheckCheck,
  Command as CommandIcon,
  CreditCard,
  FileBarChart2,
  Home,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  Phone,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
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
import { formatDateTimeIST } from "@/lib/clientFormat.js";

const NAV_CONFIG = {
  TENANT: {
    homeLabel: "Tenant Portal",
    homeHref: "/tenant",
    bottomTabs: [
      { href: "/tenant", label: "Home", icon: Home },
      { href: "/tenant/payments", label: "Payments", icon: CreditCard },
      { href: "/tenant/contacts", label: "Contacts", icon: Phone },
      { href: "/tenant/helpdesk", label: "Helpdesk", icon: LifeBuoy },
    ],
    groups: [
      {
        label: "My Stay",
        items: [
          { href: "/tenant", label: "Home", icon: Home },
          { href: "/tenant/payments", label: "Payments & Receipts", icon: CreditCard },
          { href: "/tenant/statement", label: "Financial Statement", icon: Receipt },
          { href: "/tenant/contacts", label: "Staff & House Info", icon: Phone },
        ],
      },
      {
        label: "Settings & Support",
        items: [
          { href: "/tenant/profile", label: "Profile & KYC", icon: Users },
          { href: "/tenant/helpdesk", label: "Helpdesk", icon: LifeBuoy },
        ],
      },
    ],
  },
  WARDEN: {
    homeLabel: "Warden Operations",
    homeHref: "/warden",
    bottomTabs: [
      { href: "/warden", label: "Tasks", icon: LayoutDashboard },
      { href: "/warden/verify", label: "Verify Rent", icon: CheckCheck },
      { href: "/warden/complaints", label: "Complaints", icon: LifeBuoy },
      { href: "/warden/rooms", label: "Rooms & Staff", icon: Building2 },
    ],
    groups: [
      {
        label: "Operations",
        items: [
          { href: "/warden", label: "Tasks Overview", icon: LayoutDashboard },
          { href: "/warden/verify", label: "Verify Rent", icon: CheckCheck },
          { href: "/warden/complaints", label: "Complaints", icon: LifeBuoy },
          { href: "/warden/rooms", label: "Rooms & Tenants", icon: Building2 },
          { href: "/warden/expenses", label: "Expenses & Cash", icon: Wallet },
          { href: "/warden/electricity", label: "Meter Readings", icon: Zap },
        ],
      },
    ],
  },
  OWNER: {
    homeLabel: "Owner Console",
    homeHref: "/owner",
    bottomTabs: [
      { href: "/owner", label: "Dashboard", icon: LayoutDashboard },
      { href: "/owner/billing", label: "Billing", icon: CreditCard },
      { href: "/owner/rooms", label: "Rooms", icon: Building2 },
      { href: "/owner/reports", label: "Reports", icon: FileBarChart2 },
    ],
    groups: [
      {
        label: "Operations",
        items: [
          { href: "/owner", label: "Dashboard", icon: LayoutDashboard },
          { href: "/owner/buildings", label: "Buildings & Floors", icon: Building2 },
          { href: "/owner/rooms", label: "Tenants & Beds", icon: Users },
          { href: "/owner/helpdesk", label: "Helpdesk & Notices", icon: LifeBuoy },
        ],
      },
      {
        label: "Finance & Utilities",
        items: [
          { href: "/owner/billing", label: "Billing & Receivers", icon: CreditCard },
          { href: "/owner/electricity", label: "Meter Readings", icon: Zap },
          { href: "/owner/expenses", label: "Expenses & Cash", icon: Wallet },
          { href: "/owner/reports", label: "Reports & Excel", icon: FileBarChart2 },
        ],
      },
      {
        label: "System",
        items: [
          { href: "/owner/audit", label: "Audit & Backups", icon: ShieldCheck },
          { href: "/owner/deleted-accounts", label: "Deleted Accounts", icon: Trash2 },
          { href: "/owner/settings", label: "PG Settings", icon: Settings },
          ...(process.env.NODE_ENV !== "production"
            ? [{ href: "/owner/ui-showcase", label: "UI Components", icon: LayoutGrid }]
            : []),
        ],
      },
    ],
  },
};

export function AppShell({ children, expectedRole }) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const densityPref = useUIPreferences();

  const [user, setUser] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifFilter, setNotifFilter] = useState("ALL");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useShortcut("mod+k", () => setCommandOpen((v) => !v), {
    description: "Open Quick Navigation",
  });

  const prevUnreadRef = useRef(null);

  const loadSession = useCallback(async () => {
    try {
      const data = await apiFetch("/api/auth/me");
      if (data?.user) {
        setUser(data.user);
        const count = data.unreadNotifications || 0;
        setUnreadCount(count);
        prevUnreadRef.current = count;
      }
    } catch {
      // Handled by apiFetch 401 redirect
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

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

  const handleLogout = async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      // Clear all cached user data on logout (sessionStorage, user storage, SW dynamic caches)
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
            keys.filter((k) => !k.startsWith("warden-pg-shell-")).map((k) => window.caches.delete(k))
          );
        }
      } catch {
        // ignore
      }
      router.replace("/login");
    }
  };

  const role = user?.role || expectedRole || "TENANT";
  const nav = NAV_CONFIG[role] || NAV_CONFIG.TENANT;
  const allNavItems = nav.groups.flatMap((g) => g.items);

  const isActive = (href) => {
    if (href === "/tenant" || href === "/warden" || href === "/owner") {
      return pathname === href;
    }
    return pathname.startsWith(href);
  };

  const activeItem = useMemo(
    () => allNavItems.find((item) => isActive(item.href)) || allNavItems[0],
    [allNavItems, pathname]
  );

  const isHomeRoute = pathname === nav.homeHref;

  return (
    <SidebarProvider
      className="min-h-screen w-full max-w-full bg-background"
    >
      {/* Keyframery Collapsible Sidebar (Desktop) */}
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
          {nav.groups.map((group) => (
            <SidebarGroup
              key={group.label}
              collapsible={nav.groups.length > 1}
              {...(nav.groups.length > 1 ? { defaultOpen: true } : {})}
            >
              {nav.groups.length > 1 && (
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              )}
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isActive(item.href);
                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton
                          isActive={active}
                          tooltip={item.label}
                          render={<Link href={item.href} />}
                        >
                          <Icon aria-hidden="true" />
                          <SidebarLabel>{item.label}</SidebarLabel>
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
          {user && (
            <div className="flex items-center gap-2.5 rounded-xl bg-background/80 p-2 ring-1 ring-border/70 group-data-[collapsible=icon]/sidebar:justify-center group-data-[collapsible=icon]/sidebar:p-1.5">
              <AppAvatar
                name={user.name}
                src={user.profilePhotoUrl}
                sizeClass="h-8 w-8 shrink-0"
              />
              <div className="min-w-0 flex-1 group-data-[collapsible=icon]/sidebar:hidden">
                <div className="truncate text-xs font-semibold text-foreground">
                  {user.name}
                </div>
                <div className="tabular-nums truncate text-[11px] text-muted-foreground">
                  {user.role === "TENANT" && user.roomNumber
                    ? `Room ${user.roomNumber} · Bed ${user.bedNumber}${
                        user.roomType ? ` · ${user.roomType === "AC" ? "AC" : "Non-AC"}` : ""
                      }`
                    : user.phone}
                </div>
              </div>
            </div>
          )}
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Log out"
                onClick={handleLogout}
                className="text-muted-foreground hover:text-danger"
              >
                <LogOut aria-hidden="true" />
                <SidebarLabel>Log out</SidebarLabel>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      {/* Main Content Shell */}
      <SidebarInset className="w-full min-w-0 overflow-x-clip bg-background pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 flex h-14 w-full min-w-0 items-center justify-between gap-3 border-b border-border/80 bg-surface/90 px-3.5 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {/* Mobile drawer trigger */}
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-foreground hover:bg-muted lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            {/* Desktop sidebar collapse trigger */}
            <div className="hidden items-center gap-2 lg:flex">
              <SidebarTrigger aria-label="Toggle sidebar" />
              <Separator orientation="vertical" className="h-4" />
            </div>

            {/* Keyframery Breadcrumb on Desktop, Context Title on Mobile */}
            <div className="hidden min-w-0 sm:block">
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <BreadcrumbLink render={<Link href={nav.homeHref} />}>
                      {nav.homeLabel}
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  {!isHomeRoute && activeItem && (
                    <>
                      <BreadcrumbSeparator />
                      <BreadcrumbItem>
                        <BreadcrumbPage>{activeItem.label}</BreadcrumbPage>
                      </BreadcrumbItem>
                    </>
                  )}
                </BreadcrumbList>
              </Breadcrumb>
            </div>

            <div className="min-w-0 sm:hidden">
              <span className="block truncate font-display text-sm font-bold text-foreground">
                {user?.role === "TENANT"
                  ? user.roomNumber
                    ? `Room ${user.roomNumber} · Bed ${user.bedNumber}${
                        user.roomType ? ` · ${user.roomType === "AC" ? "AC" : "Non-AC"}` : ""
                      }`
                    : activeItem?.label || "Tenant Portal"
                  : activeItem?.label || `Warden PG · ${role}`}
              </span>
              {user && (
                <p className="truncate text-[11px] text-muted-foreground">
                  {user.name}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <AppTooltip label="Quick Jump (Ctrl/⌘ + K)">
              <button
                type="button"
                aria-label="Quick navigation search"
                onClick={() => setCommandOpen(true)}
                className="hidden h-9 items-center gap-2 rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground sm:inline-flex"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Quick Jump</span>
                <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-semibold">
                  ⌘K
                </kbd>
              </button>
            </AppTooltip>

          <AppTooltip label="Toggle Compact Density">
            <Toggle
              size="icon"
              aria-label="Toggle compact UI density"
              pressed={densityPref?.value === "compact"}
              onPressedChange={(pressed) =>
                densityPref?.set(pressed ? "compact" : "comfortable")
              }
              className="hidden h-9 w-9 rounded-xl border border-border bg-surface text-muted-foreground hover:bg-muted data-pressed:border-primary data-pressed:bg-primary-soft data-pressed:text-primary sm:inline-flex"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </Toggle>
          </AppTooltip>

            <AppTooltip label="Notifications">
              <button
                type="button"
                aria-label="Open notifications"
                onClick={() => setNotifOpen(true)}
                className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-foreground transition hover:bg-muted sm:h-9 sm:w-9"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="tabular-nums absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white shadow-sm">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>
            </AppTooltip>

            <Link
              href={
                role === "TENANT"
                  ? "/tenant/profile"
                  : role === "OWNER"
                    ? "/owner/settings"
                    : "/warden"
              }
              aria-label="Account profile"
              className="flex h-11 w-11 items-center justify-center rounded-xl transition hover:opacity-90 sm:h-9 sm:w-9"
            >
              <AppAvatar
                name={user?.name || "U"}
                src={user?.profilePhotoUrl}
                sizeClass="h-9 w-9"
              />
            </Link>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="mx-auto w-full min-w-0 max-w-6xl px-3.5 py-4 sm:px-6 sm:py-6">
          {children}
        </main>
      </SidebarInset>

      {/* 4-Tab Mobile Bottom Navigation with Safe Area Inset */}
      <nav
        aria-label="Bottom Navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        {nav.bottomTabs.map((tab) => {
          const Icon = tab.icon;
          const active = isActive(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold transition-colors ${
                active ? "text-primary" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {active && (
                <span className="absolute top-0 h-0.5 w-8 rounded-full bg-primary" />
              )}
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="max-w-full truncate">{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Mobile Navigation Drawer */}
      <AppDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        side="left"
        title="Warden PG"
        subtitle={`${role} Portal`}
      >
        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="space-y-4">
            {nav.groups.map((group) => (
              <div key={group.label} className="space-y-1">
                <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {group.label}
                </p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
                        active
                          ? "bg-primary-soft font-semibold text-primary"
                          : "text-foreground hover:bg-muted"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setCommandOpen(true);
              }}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
            >
              <CommandIcon className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Quick Jump</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-danger hover:bg-danger-soft"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </AppDrawer>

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
          <div className="no-scrollbar overflow-x-auto pb-0.5">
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
              {allNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem
                    key={item.href}
                    value={item.href}
                    keywords={[item.label]}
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
    </SidebarProvider>
  );
}
