"use client";

import Link from "next/link";
import { Building2, Users } from "lucide-react";

/**
 * Clean top segmented pill switcher bridging Owner's two property views
 * (/owner/buildings and /owner/rooms) without breaking existing URLs.
 */
export function PropertySwitch({ active = "buildings" }) {
  const items = [
    { key: "buildings", href: "/owner/buildings", label: "Buildings & Floors", icon: Building2 },
    { key: "rooms", href: "/owner/rooms", label: "Tenants & Beds", icon: Users },
  ];

  return (
    <div
      role="tablist"
      aria-label="Property views"
      className="inline-flex w-full rounded-2xl border border-border bg-muted/60 p-1 sm:w-auto"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isCurrent = active === item.key;
        return (
          <Link
            key={item.key}
            href={item.href}
            role="tab"
            aria-selected={isCurrent}
            className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:flex-initial ${
              isCurrent
                ? "bg-surface text-foreground shadow-sm ring-1 ring-border/70"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className={`h-4 w-4 ${isCurrent ? "text-primary" : ""}`} aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  );
}
