"use client";

import { cn } from "@/lib/utils";

/**
 * Warden PG Brand Logo
 * Visual metaphor: A protective shield merged with a pitched-roof residence
 * and an arched smart-key doorway — symbolizing safe PG living, verified
 * rent ledgers, and effortless access for Tenants, Wardens, and Owners.
 */
export function BrandLogoMark({
  className = "h-10 w-10",
  variant = "filled", // "filled" | "glass" | "outline"
}) {
  const isGlass = variant === "glass";
  const isOutline = variant === "outline";

  return (
    <div
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-2xl select-none",
        variant === "filled" &&
          "bg-primary text-primary-foreground shadow-[0_6px_18px_-4px_rgba(79,70,229,0.45)]",
        isGlass &&
          "bg-white/14 text-white ring-1 ring-white/25 backdrop-blur-md shadow-[0_8px_24px_rgba(15,23,42,0.28)]",
        isOutline && "border border-border bg-surface text-primary shadow-xs",
        className
      )}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-[64%] w-[64%]"
      >
        {/* Protective Shield + Pitched Roof Silhouette */}
        <path
          d="M20 4.5L7.5 11.2V19.6C7.5 27.3 12.8 33.7 20 35.8C27.2 33.7 32.5 27.3 32.5 19.6V11.2L20 4.5Z"
          stroke="currentColor"
          strokeWidth="2.35"
          strokeLinejoin="round"
        />
        {/* Inner Residence Roofline */}
        <path
          d="M12.5 18.2L20 12.2L27.5 18.2"
          stroke="currentColor"
          strokeWidth="2.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Smart-Key Arched Doorway */}
        <path
          d="M16.5 27.5V22.2C16.5 20.267 18.067 18.7 20 18.7C21.933 18.7 23.5 20.267 23.5 22.2V27.5"
          stroke="currentColor"
          strokeWidth="2.35"
          strokeLinecap="round"
        />
        {/* Keyhole / Hearth Dot */}
        <circle cx="20" cy="23.2" r="1.45" fill="currentColor" />
      </svg>
    </div>
  );
}

export function BrandLogo({
  size = "md",
  tone = "dark", // "dark" (for light bg) | "light" (for dark/indigo bg)
  showTagline = true,
  className = "",
}) {
  const sizes = {
    sm: { mark: "h-9 w-9 rounded-xl", title: "text-base", sub: "text-[10px]" },
    md: { mark: "h-11 w-11 rounded-2xl", title: "text-lg", sub: "text-[11px]" },
    lg: { mark: "h-12 w-12 rounded-2xl", title: "text-xl", sub: "text-xs" },
  }[size] || { mark: "h-11 w-11 rounded-2xl", title: "text-lg", sub: "text-[11px]" };

  const isLight = tone === "light";

  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <BrandLogoMark
        className={sizes.mark}
        variant={isLight ? "glass" : "filled"}
      />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "font-display font-bold tracking-tight",
              sizes.title,
              isLight ? "text-white" : "text-foreground"
            )}
          >
            Warden PG
          </span>
        </div>
        {showTagline && (
          <p
            className={cn(
              "font-semibold uppercase tracking-wider",
              sizes.sub,
              isLight ? "text-indigo-200/90" : "text-muted-foreground"
            )}
          >
            Accommodation &amp; Rent OS
          </p>
        )}
      </div>
    </div>
  );
}
