"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Download,
  LogOut,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useAppShell } from "@/components/layout/AppShell.jsx";
import { useToast, useUIPreferences } from "@/components/ui/ClientProviders.jsx";
import { AppAvatar, Card, ConfirmDialog } from "@/components/ui/Primitives.jsx";
import { NAV_CONFIG } from "@/config/navigation.js";

/**
 * Swiggy / Zomato-style Account & More hub shared by Tenant, Warden, and Owner.
 * Gives every secondary page a crisp, thumb-friendly home with live badges,
 * install app prompt, UI preferences, quick search, and safe logout confirmation.
 */
export function HubMenuView({ role, showDensityToggle = false }) {
  const { user, navBadges, logout, openQuickJump } = useAppShell();
  const { canInstall, promptInstall } = useToast();
  const densityPref = useUIPreferences();
  const [confirmLogout, setConfirmLogout] = useState(false);

  const nav = NAV_CONFIG[role] || NAV_CONFIG.TENANT;
  const groups = nav.moreGroups || [];
  const isCompact = densityPref?.value === "compact";

  return (
    <div className="mx-auto max-w-2xl space-y-4 sm:space-y-5">
      {/* User Identity Card */}
      <Card className="flex items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <AppAvatar
            name={user?.name || "User"}
            src={user?.profilePhotoUrl}
            sizeClass="h-12 w-12 shrink-0 rounded-2xl"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="truncate font-display text-base font-bold text-foreground sm:text-lg">
                {user?.name || "Loading…"}
              </h2>
              <span className="rounded-md bg-primary-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                {role}
              </span>
            </div>
            <p className="tabular-nums mt-0.5 truncate text-xs text-muted-foreground">
              {user?.phone || ""}
              {user?.role === "TENANT" && user?.roomNumber
                ? ` · Rm ${user.roomNumber} Bed ${user.bedNumber || "-"}`
                : ""}
            </p>
          </div>
        </div>
        {role === "TENANT" && (
          <Link
            href="/tenant/profile"
            className="tap-press shrink-0 rounded-xl bg-primary-soft px-3.5 py-2 text-xs font-bold text-primary transition hover:bg-primary/15"
          >
            Edit
          </Link>
        )}
      </Card>

      {/* Non-intrusive PWA Install Card (replaces viewport-shifting top web banner) */}
      {canInstall && (
        <button
          type="button"
          onClick={promptInstall}
          className="tap-press flex w-full items-center gap-3.5 rounded-2xl bg-gradient-to-r from-primary to-indigo-700 p-4 text-left text-white shadow-elevated"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <Download className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block font-display text-sm font-bold">
              Install Warden PG App
            </span>
            <span className="block text-xs text-indigo-100">
              Add to home screen for faster app experience
            </span>
          </div>
          <span className="shrink-0 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-primary">
            Install
          </span>
        </button>
      )}

      {/* Grouped Action Lists */}
      {groups.map((group) => (
        <section key={group.label} className="space-y-2">
          <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {group.label}
          </h3>
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-card divide-y divide-border/70">
            {group.items.map((item) => {
              const Icon = item.icon;
              const badgeVal = item.badgeKey ? Number(navBadges[item.badgeKey] || 0) : 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex min-h-[60px] items-center gap-3.5 px-4 py-3 transition hover:bg-muted/50 active:bg-muted/80"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      item.tint || "bg-primary-soft text-primary"
                    }`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-display text-sm font-semibold text-foreground">
                        {item.label}
                      </span>
                      {badgeVal > 0 && (
                        <span className="tabular-nums inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-danger px-1.5 text-[10px] font-bold text-white">
                          {badgeVal > 99 ? "99+" : badgeVal}
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <p className="truncate text-xs text-muted-foreground">{item.description}</p>
                    )}
                  </div>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-muted-foreground/60"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </section>
      ))}

      {/* App Preferences & Logout */}
      <section className="space-y-2">
        <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          App &amp; Session
        </h3>
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-card divide-y divide-border/70">
          <button
            type="button"
            onClick={openQuickJump}
            className={`${
              role === "TENANT" ? "hidden lg:flex" : "flex"
            } min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition hover:bg-muted/50 active:bg-muted/80`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
              <Search className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="block font-display text-sm font-semibold text-foreground">
                Quick Search Pages
              </span>
              <span className="block text-xs text-muted-foreground">
                Jump directly to any screen
              </span>
            </div>
            <ChevronRight
              className="h-4 w-4 shrink-0 text-muted-foreground/60"
              aria-hidden="true"
            />
          </button>

          {showDensityToggle && (
            <button
              type="button"
              onClick={() => densityPref?.set(isCompact ? "comfortable" : "compact")}
              className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition hover:bg-muted/50 active:bg-muted/80"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="block font-display text-sm font-semibold text-foreground">
                  Display Density
                </span>
                <span className="block text-xs text-muted-foreground">
                  Currently {isCompact ? "Compact" : "Comfortable"}
                </span>
              </div>
              <span className="rounded-full bg-primary-soft px-3 py-1 text-[11px] font-bold text-primary">
                {isCompact ? "Compact" : "Standard"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            className="flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left transition hover:bg-danger-soft/50 active:bg-danger-soft"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-danger-soft text-danger">
              <LogOut className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="block font-display text-sm font-bold text-danger">
                Log out
              </span>
              <span className="block text-xs text-muted-foreground">
                Sign out safely from this device
              </span>
            </div>
          </button>
        </div>
      </section>

      <p className="pb-2 text-center text-[11px] font-medium text-muted-foreground/70">
        Warden PG · {role === "TENANT" ? "Resident" : role === "WARDEN" ? "Operations" : "Owner"} App · v1.0
      </p>

      <ConfirmDialog
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          logout();
        }}
        title="Log out of Warden PG?"
        message="You will need your phone number and 4-digit PIN to sign back in."
        confirmLabel="Log out"
        variant="danger"
      />
    </div>
  );
}
