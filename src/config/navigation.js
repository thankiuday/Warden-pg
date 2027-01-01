import {
  Building2,
  CalendarClock,
  CheckCheck,
  CreditCard,
  FileBarChart2,
  Grid2x2,
  Home,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  Megaphone,
  Phone,
  PiggyBank,
  Receipt,
  Settings,
  ShieldCheck,
  Trash2,
  UserCircle,
  Users,
  Utensils,
  Wallet,
  Wrench,
  Zap,
} from "lucide-react";

/**
 * Single source of truth for Warden PG navigation across mobile bottom tabs,
 * desktop sidebar, Account/More hubs, contextual top-bar titles, and Quick Jump.
 *
 * Every existing URL remains live so bookmarks, manifest shortcuts, and
 * notification actionUrl deep links continue to work without breaking.
 */
export const NAV_CONFIG = {
  TENANT: {
    homeLabel: "Tenant Portal",
    homeHref: "/tenant",
    accountHref: "/tenant/account",
    bottomTabs: [
      {
        href: "/tenant",
        label: "Home",
        icon: Home,
        match: (p) => p === "/tenant",
      },
      {
        href: "/tenant/payments",
        label: "Pay",
        icon: CreditCard,
        match: (p) => p.startsWith("/tenant/payments") || p.startsWith("/tenant/statement"),
      },
      {
        href: "/tenant/helpdesk",
        label: "Help",
        icon: LifeBuoy,
        badgeKey: "openTickets",
        match: (p) => p.startsWith("/tenant/helpdesk"),
      },
      {
        href: "/tenant/account",
        label: "Account",
        icon: UserCircle,
        match: (p) =>
          p.startsWith("/tenant/account") ||
          p.startsWith("/tenant/profile") ||
          p.startsWith("/tenant/contacts"),
      },
    ],
    sidebarGroups: [
      {
        label: "My Stay",
        items: [
          { href: "/tenant", label: "Home", icon: Home },
          { href: "/tenant/payments", label: "Payments", icon: CreditCard },
          { href: "/tenant/statement", label: "Statement", icon: Receipt },
          { href: "/tenant/contacts", label: "House & Staff", icon: Phone },
        ],
      },
      {
        label: "Support & Account",
        items: [
          { href: "/tenant/helpdesk", label: "Helpdesk", icon: LifeBuoy, badgeKey: "openTickets" },
          { href: "/tenant/profile", label: "Profile & KYC", icon: UserCircle },
        ],
      },
    ],
    moreGroups: [
      {
        label: "Stay & House",
        items: [
          {
            href: "/tenant/contacts",
            label: "Staff Directory",
            description: "Call or WhatsApp warden, cook & support",
            icon: Phone,
            tint: "bg-info-soft text-info",
          },
          {
            href: "/tenant/contacts#house",
            label: "House Info & Wi-Fi",
            description: "Wi-Fi credentials, address & PG rules",
            icon: Building2,
            tint: "bg-violet-50 text-violet-700",
          },
        ],
      },
      {
        label: "Money & Records",
        items: [
          {
            href: "/tenant/statement",
            label: "Financial Statement",
            description: "Complete ledger, CSV & printable receipt",
            icon: Receipt,
            tint: "bg-success-soft text-success",
          },
        ],
      },
      {
        label: "Account & Security",
        items: [
          {
            href: "/tenant/profile",
            label: "Profile & KYC",
            description: "Guardian info, ID document & stay history",
            icon: UserCircle,
            tint: "bg-primary-soft text-primary",
          },
          {
            href: "/tenant/profile#security-pin",
            label: "Change Login PIN",
            description: "Update your 4-digit access PIN",
            icon: ShieldCheck,
            tint: "bg-warning-soft text-warning",
          },
          {
            href: "/tenant/leave-notice",
            label: "Leave Notice",
            description: "Submit vacating date & track notice period",
            icon: CalendarClock,
            tint: "bg-danger-soft text-danger",
          },
          {
            href: "/tenant/mess",
            label: "Mess Menu & Meals",
            description: "View weekly menu & toggle meal skips",
            icon: Utensils,
            tint: "bg-warning-soft text-warning",
          },
        ],
      },
    ],
    routes: [
      { path: "/tenant", title: "Home", isRoot: true },
      { path: "/tenant/payments", title: "Payments", isRoot: true },
      { path: "/tenant/statement", title: "Statement", backHref: "/tenant/payments", parentLabel: "Payments" },
      { path: "/tenant/helpdesk", title: "Helpdesk", isRoot: true },
      { path: "/tenant/account", title: "Account", isRoot: true },
      { path: "/tenant/contacts", title: "House & Staff", backHref: "/tenant/account", parentLabel: "Account" },
      { path: "/tenant/profile", title: "Profile & KYC", backHref: "/tenant/account", parentLabel: "Account" },
      { path: "/tenant/leave-notice", title: "Leave Notice", backHref: "/tenant/account", parentLabel: "Account" },
      { path: "/tenant/mess", title: "Mess Menu", backHref: "/tenant/account", parentLabel: "Account" },
    ],
  },

  WARDEN: {
    homeLabel: "Warden Ops",
    homeHref: "/warden",
    accountHref: "/warden/more",
    bottomTabs: [
      {
        href: "/warden",
        label: "Home",
        icon: LayoutDashboard,
        match: (p) => p === "/warden",
      },
      {
        href: "/warden/verify",
        label: "Verify",
        icon: CheckCheck,
        badgeKey: "pendingClaims",
        match: (p) => p.startsWith("/warden/verify"),
      },
      {
        href: "/warden/rooms",
        label: "Rooms",
        icon: Building2,
        match: (p) => p.startsWith("/warden/rooms"),
      },
      {
        href: "/warden/complaints",
        label: "Tickets",
        icon: LifeBuoy,
        badgeKey: "openTickets",
        match: (p) => p.startsWith("/warden/complaints"),
      },
      {
        href: "/warden/more",
        label: "More",
        icon: Grid2x2,
        match: (p) =>
          p.startsWith("/warden/more") ||
          p.startsWith("/warden/expenses") ||
          p.startsWith("/warden/electricity") ||
          p.startsWith("/warden/staff"),
      },
    ],
    sidebarGroups: [
      {
        label: "Daily Ops",
        items: [
          { href: "/warden", label: "Home", icon: LayoutDashboard },
          { href: "/warden/verify", label: "Verify Rent", icon: CheckCheck, badgeKey: "pendingClaims" },
          { href: "/warden/complaints", label: "Tickets", icon: LifeBuoy, badgeKey: "openTickets" },
          { href: "/warden/rooms", label: "Rooms & Beds", icon: Building2 },
        ],
      },
      {
        label: "Finance & Utilities",
        items: [
          { href: "/warden/expenses", label: "Expenses", icon: Wallet },
          { href: "/warden/electricity", label: "Meters", icon: Zap },
        ],
      },
      {
        label: "Directory",
        items: [
          { href: "/warden/staff", label: "Staff", icon: Phone },
        ],
      },
    ],
    moreGroups: [
      {
        label: "Finance & Utilities",
        items: [
          {
            href: "/warden/expenses",
            label: "Expenses & Cash",
            description: "Record petty expenses & check cash in hand",
            icon: Wallet,
            tint: "bg-success-soft text-success",
          },
          {
            href: "/warden/electricity",
            label: "Meter Readings",
            description: "Log monthly room electricity readings",
            icon: Zap,
            tint: "bg-warning-soft text-warning",
          },
        ],
      },
      {
        label: "Directory",
        items: [
          {
            href: "/warden/staff",
            label: "Staff Availability",
            description: "Call staff & toggle On Leave / Available",
            icon: Phone,
            tint: "bg-info-soft text-info",
          },
          {
            href: "/warden/leave-notices",
            label: "Leave Notices",
            description: "Review upcoming tenant vacating dates",
            icon: CalendarClock,
            tint: "bg-warning-soft text-warning",
          },
          {
            href: "/warden/operations",
            label: "Operations Hub",
            description: "Leads, maintenance, visitors & mess count",
            icon: Wrench,
            tint: "bg-info-soft text-info",
          },
        ],
      },
    ],
    routes: [
      { path: "/warden", title: "Home", isRoot: true },
      { path: "/warden/verify", title: "Verify Rent", isRoot: true },
      { path: "/warden/rooms", title: "Rooms & Beds", isRoot: true },
      { path: "/warden/complaints", title: "Tickets", isRoot: true },
      { path: "/warden/more", title: "More", isRoot: true },
      { path: "/warden/expenses", title: "Expenses & Cash", backHref: "/warden/more", parentLabel: "More" },
      { path: "/warden/electricity", title: "Meter Readings", backHref: "/warden/more", parentLabel: "More" },
      { path: "/warden/staff", title: "Staff Availability", backHref: "/warden/more", parentLabel: "More" },
      { path: "/warden/leave-notices", title: "Leave Notices", backHref: "/warden/more", parentLabel: "More" },
      { path: "/warden/operations", title: "Operations Hub", backHref: "/warden/more", parentLabel: "More" },
    ],
  },

  OWNER: {
    homeLabel: "Owner Console",
    homeHref: "/owner",
    accountHref: "/owner/more",
    bottomTabs: [
      {
        href: "/owner",
        label: "Home",
        icon: LayoutDashboard,
        match: (p) => p === "/owner",
      },
      {
        href: "/owner/buildings",
        label: "Property",
        icon: Building2,
        match: (p) => p.startsWith("/owner/buildings") || p.startsWith("/owner/rooms"),
      },
      {
        href: "/owner/billing",
        label: "Money",
        icon: CreditCard,
        badgeKey: "pendingClaims",
        match: (p) => p.startsWith("/owner/billing"),
      },
      {
        href: "/owner/helpdesk",
        label: "Help",
        icon: LifeBuoy,
        badgeKey: "openTickets",
        match: (p) => p.startsWith("/owner/helpdesk"),
      },
      {
        href: "/owner/more",
        label: "More",
        icon: Grid2x2,
        badgeDotKey: "flaggedMeters",
        match: (p) =>
          p.startsWith("/owner/more") ||
          p.startsWith("/owner/deposits") ||
          p.startsWith("/owner/electricity") ||
          p.startsWith("/owner/expenses") ||
          p.startsWith("/owner/reports") ||
          p.startsWith("/owner/settings") ||
          p.startsWith("/owner/audit") ||
          p.startsWith("/owner/deleted-accounts") ||
          p.startsWith("/owner/ui-showcase"),
      },
    ],
    sidebarGroups: [
      {
        label: "Property & Ops",
        items: [
          { href: "/owner", label: "Home", icon: LayoutDashboard },
          { href: "/owner/buildings", label: "Buildings", icon: Building2 },
          { href: "/owner/rooms", label: "Tenants & Beds", icon: Users },
          { href: "/owner/helpdesk", label: "Helpdesk", icon: LifeBuoy, badgeKey: "openTickets" },
        ],
      },
      {
        label: "Finance",
        items: [
          { href: "/owner/billing", label: "Billing", icon: CreditCard, badgeKey: "pendingClaims" },
          { href: "/owner/deposits", label: "Deposits", icon: PiggyBank },
          { href: "/owner/electricity", label: "Meters", icon: Zap, badgeKey: "flaggedMeters" },
          { href: "/owner/expenses", label: "Expenses", icon: Wallet },
          { href: "/owner/reports", label: "Reports", icon: FileBarChart2 },
        ],
      },
      {
        label: "System",
        items: [
          { href: "/owner/settings", label: "Settings", icon: Settings },
          { href: "/owner/audit", label: "Audit & Backups", icon: ShieldCheck },
          { href: "/owner/deleted-accounts", label: "Deleted Accounts", icon: Trash2 },
          ...(process.env.NODE_ENV !== "production"
            ? [{ href: "/owner/ui-showcase", label: "UI Kit", icon: LayoutGrid }]
            : []),
        ],
      },
    ],
    moreGroups: [
      {
        label: "Finance & Analytics",
        items: [
          {
            href: "/owner/deposits",
            label: "Security Deposits",
            description: "On-hold deposit ledger, refund queue & export",
            icon: PiggyBank,
            tint: "bg-success-soft text-success",
          },
          {
            href: "/owner/expenses",
            label: "Expenses & Cash",
            description: "Approve expenses & settle warden cash",
            icon: Wallet,
            tint: "bg-success-soft text-success",
          },
          {
            href: "/owner/electricity",
            label: "Meter Readings",
            description: "Review flagged spikes & split room bills",
            icon: Zap,
            tint: "bg-warning-soft text-warning",
            badgeKey: "flaggedMeters",
          },
          {
            href: "/owner/reports",
            label: "Reports & Excel",
            description: "In-app views & 11-tab Excel export",
            icon: FileBarChart2,
            tint: "bg-info-soft text-info",
          },
        ],
      },
      {
        label: "Administration",
        items: [
          {
            href: "/owner/settings",
            label: "PG Settings",
            description: "Rules, billing policy, Wi-Fi & email test",
            icon: Settings,
            tint: "bg-primary-soft text-primary",
          },
          {
            href: "/owner/settings?tab=wardens",
            label: "Warden Logins",
            description: "Manage warden accounts & building access",
            icon: Users,
            tint: "bg-violet-50 text-violet-700",
          },
          {
            href: "/owner/settings?tab=staff",
            label: "Staff Directory",
            description: "Contacts shown to residents",
            icon: Phone,
            tint: "bg-slate-100 text-slate-700",
          },
          {
            href: "/owner/helpdesk?tab=notices",
            label: "Announcements",
            description: "Pin notices on Tenant Home",
            icon: Megaphone,
            tint: "bg-warning-soft text-warning",
          },
          {
            href: "/owner/leave-notices",
            label: "Leave Notices",
            description: "Acknowledge tenant vacating notices",
            icon: CalendarClock,
            tint: "bg-danger-soft text-danger",
          },
          {
            href: "/owner/operations",
            label: "Operations Hub",
            description: "Building P&L, salaries, leads, assets & mess",
            icon: Wrench,
            tint: "bg-info-soft text-info",
          },
        ],
      },
      {
        label: "Safety & System",
        items: [
          {
            href: "/owner/audit",
            label: "Audit & Backups",
            description: "Security timeline, archives & DB backups",
            icon: ShieldCheck,
            tint: "bg-info-soft text-info",
          },
          {
            href: "/owner/deleted-accounts",
            label: "Deleted Accounts",
            description: "48-hour recovery bin & permanent purge",
            icon: Trash2,
            tint: "bg-danger-soft text-danger",
          },
          ...(process.env.NODE_ENV !== "production"
            ? [
                {
                  href: "/owner/ui-showcase",
                  label: "UI Components",
                  description: "Internal dev showcase",
                  icon: LayoutGrid,
                  tint: "bg-muted text-muted-foreground",
                },
              ]
            : []),
        ],
      },
    ],
    routes: [
      { path: "/owner", title: "Home", isRoot: true },
      { path: "/owner/buildings", title: "Buildings", isRoot: true },
      {
        path: "/owner/buildings/",
        prefix: true,
        title: "Building Details",
        backHref: "/owner/buildings",
        parentLabel: "Buildings",
      },
      { path: "/owner/rooms", title: "Tenants & Beds", isRoot: true },
      { path: "/owner/billing", title: "Money", isRoot: true },
      { path: "/owner/helpdesk", title: "Helpdesk", isRoot: true },
      { path: "/owner/more", title: "More", isRoot: true },
      { path: "/owner/deposits", title: "Deposits", backHref: "/owner/more", parentLabel: "More" },
      { path: "/owner/electricity", title: "Meter Readings", backHref: "/owner/more", parentLabel: "More" },
      { path: "/owner/expenses", title: "Expenses & Cash", backHref: "/owner/more", parentLabel: "More" },
      { path: "/owner/reports", title: "Reports", backHref: "/owner/more", parentLabel: "More" },
      { path: "/owner/settings", title: "PG Settings", backHref: "/owner/more", parentLabel: "More" },
      { path: "/owner/leave-notices", title: "Leave Notices", backHref: "/owner/more", parentLabel: "More" },
      { path: "/owner/operations", title: "Operations Hub", backHref: "/owner/more", parentLabel: "More" },
      { path: "/owner/audit", title: "Audit & Backups", backHref: "/owner/more", parentLabel: "More" },
      { path: "/owner/deleted-accounts", title: "Deleted Accounts", backHref: "/owner/more", parentLabel: "More" },
      { path: "/owner/ui-showcase", title: "UI Kit", backHref: "/owner/more", parentLabel: "More" },
    ],
  },
};

export function getActiveRouteMeta(role, pathname) {
  const nav = NAV_CONFIG[role] || NAV_CONFIG.TENANT;
  const route =
    nav.routes.find((r) => (r.prefix ? pathname.startsWith(r.path) : pathname === r.path)) ||
    nav.routes[0];

  const isHomeRoute = pathname === nav.homeHref;
  const breadcrumbs = [];

  if (!isHomeRoute) {
    if (route.parentLabel && route.backHref && route.backHref !== nav.homeHref) {
      breadcrumbs.push({ label: route.parentLabel, href: route.backHref });
    }
    breadcrumbs.push({ label: route.title, href: pathname, current: true });
  }

  return {
    ...route,
    isHomeRoute,
    breadcrumbs,
  };
}

export function getAllQuickJumpItems(role) {
  const nav = NAV_CONFIG[role] || NAV_CONFIG.TENANT;
  const seen = new Set();
  const items = [];

  for (const group of nav.sidebarGroups) {
    for (const item of group.items) {
      if (!seen.has(item.href)) {
        seen.add(item.href);
        items.push({ href: item.href, label: item.label, group: group.label, icon: item.icon });
      }
    }
  }

  for (const group of nav.moreGroups || []) {
    for (const item of group.items) {
      if (!seen.has(item.href)) {
        seen.add(item.href);
        items.push({ href: item.href, label: item.label, group: group.label, icon: item.icon });
      }
    }
  }

  return items;
}
