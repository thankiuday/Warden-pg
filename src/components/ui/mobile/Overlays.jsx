"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, X, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { triggerHaptic } from "./Controls.jsx";

/**
 * Safe-area-aware sticky bottom CTA bar anchored directly above the mobile bottom tab bar.
 * Signals ToastRegion via `data-sticky-bar="true"` so toasts float cleanly above it.
 */
export function StickyBottomBar({ children, className = "" }) {
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    document.documentElement.setAttribute("data-sticky-bar", "true");
    return () => {
      document.documentElement.removeAttribute("data-sticky-bar");
    };
  }, []);

  return (
    <div
      className={cn(
        "fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border/80 bg-surface/95 px-3.5 py-2.5 shadow-[0_-6px_24px_rgba(15,23,42,0.08)] backdrop-blur-lg [[data-keyboard-open=true]_&]:hidden lg:hidden",
        className
      )}
    >
      <div className="mx-auto flex max-w-lg items-center gap-2.5">{children}</div>
    </div>
  );
}

/**
 * Thumb-zone floating action button (auto-clears bottom nav on mobile).
 */
export function FabButton({
  icon: Icon,
  label,
  onClick,
  ariaLabel,
  className = "",
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        triggerHaptic(8);
        onClick?.(e);
      }}
      aria-label={ariaLabel || label}
      className={cn(
        "tap-press fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30 inline-flex h-14 min-w-[56px] items-center justify-center gap-2 rounded-full bg-primary px-5 font-display text-sm font-bold text-primary-foreground shadow-elevated ring-2 ring-surface/90 transition hover:bg-primary-hover focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/35 [[data-keyboard-open=true]_&]:hidden lg:bottom-6 lg:right-6 lg:h-12 lg:[[data-keyboard-open=true]_&]:inline-flex",
        className
      )}
    >
      {Icon && <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />}
      {label && <span>{label}</span>}
    </button>
  );
}

/**
 * Sticky bottom action container for tall BottomSheets so Save / Next / Complete
 * buttons always remain visible in the thumb zone.
 */
export function SheetFooterBar({ children, className = "" }) {
  return (
    <div
      className={cn(
        "sticky -bottom-5 -mx-5 mt-4 flex items-center gap-2.5 border-t border-border/80 bg-surface/95 px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] backdrop-blur-md [[data-keyboard-open=true]_&]:static [[data-keyboard-open=true]_&]:mx-0 [[data-keyboard-open=true]_&]:px-0 [[data-keyboard-open=true]_&]:pb-2 [[data-keyboard-open=true]_&]:backdrop-blur-none sm:-bottom-6 sm:-mx-6 sm:px-6 sm:pb-4",
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Full-bleed dark-backdrop media viewer with zoom toggle, download/open action,
 * and optional sticky thumb-zone `footer` slot (e.g. Approve / Reject directly inside receipt viewer).
 */
export function MediaPreviewSheet({
  open,
  onClose,
  src,
  title = "Preview",
  subtitle,
  isPdf = false,
  footer,
}) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!open) {
      setZoomed(false);
      return undefined;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || !src) return null;

  const detectedPdf = isPdf || /\.pdf(\?|$)/i.test(src);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[90] flex flex-col bg-slate-950/95 text-white backdrop-blur-sm"
    >
      {/* Top bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-5">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm font-bold text-white">{title}</p>
          {subtitle && (
            <p className="truncate text-xs text-white/65">{subtitle}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!detectedPdf && (
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              aria-label={zoomed ? "Zoom out" : "Zoom in"}
              className="tap-press flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
            >
              {zoomed ? (
                <ZoomOut className="h-4.5 w-4.5" aria-hidden="true" />
              ) : (
                <ZoomIn className="h-4.5 w-4.5" aria-hidden="true" />
              )}
            </button>
          )}
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open original file"
            className="tap-press flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            {detectedPdf ? (
              <Download className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <ExternalLink className="h-4.5 w-4.5" aria-hidden="true" />
            )}
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="tap-press flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Media viewport */}
      <div
        className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-3 sm:p-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        {detectedPdf ? (
          <div className="flex max-w-sm flex-col items-center gap-4 rounded-2xl border border-white/15 bg-white/5 p-6 text-center">
            <p className="font-display text-base font-bold text-white">PDF Document</p>
            <p className="text-xs leading-relaxed text-white/70">
              Tap below to open or download this PDF document securely.
            </p>
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              className="tap-press inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Open PDF
            </a>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={title}
            onClick={() => setZoomed((z) => !z)}
            className={cn(
              "rounded-xl object-contain transition-transform duration-200 select-none",
              zoomed
                ? "max-h-none w-auto max-w-none scale-150 cursor-zoom-out"
                : "max-h-full max-w-full cursor-zoom-in"
            )}
          />
        )}
      </div>

      {/* Optional sticky bottom actions (e.g. Approve / Reject receipt right inside viewer) */}
      {footer && (
        <div className="shrink-0 border-t border-white/10 bg-slate-900/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md">
          <div className="mx-auto max-w-lg">{footer}</div>
        </div>
      )}
    </div>
  );
}
