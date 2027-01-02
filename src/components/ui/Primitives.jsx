"use client";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/keyframery/alert-dialog";
import { Badge } from "@/components/keyframery/badge";
import { Button as KfButton } from "@/components/keyframery/button";
import { Card as KfCard } from "@/components/keyframery/card";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/keyframery/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/keyframery/drawer";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/keyframery/empty";
import { Skeleton } from "@/components/keyframery/skeleton";
import { Spinner } from "@/components/keyframery/spinner";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  RotateCcw,
  Trash2,
  Wrench,
  X,
} from "lucide-react";

export * from "./FormControls.jsx";
export * from "./DataDisplay.jsx";

export function Card({ children, className = "", onClick }) {
  return (
    <KfCard
      data-card=""
      interactive={Boolean(onClick)}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick(e);
              }
            }
          : undefined
      }
      className={cn(
        "min-w-0 p-4 sm:p-5",
        onClick && "w-full text-left",
        className
      )}
    >
      {children}
    </KfCard>
  );
}

const PILL_CONFIG = {
  ACTIVE: { variant: "success", cls: "", icon: CheckCircle2 },
  PAID: { variant: "success", cls: "", icon: CheckCircle2 },
  CLOSED: { variant: "success", cls: "", icon: CheckCircle2 },
  RESOLVED: { variant: "success", cls: "", icon: CheckCircle2 },
  VERIFIED: { variant: "success", cls: "", icon: CheckCircle2 },
  APPROVED: { variant: "success", cls: "", icon: CheckCircle2 },
  COMPLETED: { variant: "success", cls: "", icon: CheckCircle2 },
  HELD: { variant: "success", cls: "", icon: CheckCircle2 },
  REFUNDED: { variant: "secondary", cls: "bg-info-soft text-info shadow-[inset_0_0_0_1px_rgb(3_105_161/0.2)]", icon: CheckCircle2 },
  PENDING_COLLECTION: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  REFUND_PENDING: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  FORFEITED: { variant: "destructive", cls: "", icon: AlertTriangle },
  NOT_APPLICABLE: { variant: "secondary", cls: "", icon: Info },
  AVAILABLE: { variant: "success", cls: "", icon: CheckCircle2 },
  VACANT: { variant: "success", cls: "", icon: CheckCircle2 },
  BILLED: { variant: "success", cls: "", icon: CheckCircle2 },

  PENDING: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  EXPIRING: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  EXPIRING_SOON: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  IN_PROGRESS: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  RESERVED: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  FLAGGED: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: AlertTriangle,
  },
  SUBMITTED: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },

  RECORDED: {
    variant: "secondary",
    cls: "bg-primary-soft text-primary shadow-[inset_0_0_0_1px_rgb(79_70_229/0.2)]",
    icon: Info,
  },
  OCCUPIED: {
    variant: "secondary",
    cls: "bg-primary-soft text-primary shadow-[inset_0_0_0_1px_rgb(79_70_229/0.2)]",
    icon: Info,
  },
  OPEN: {
    variant: "secondary",
    cls: "bg-primary-soft text-primary shadow-[inset_0_0_0_1px_rgb(79_70_229/0.2)]",
    icon: Info,
  },
  INFO: {
    variant: "secondary",
    cls: "bg-primary-soft text-primary shadow-[inset_0_0_0_1px_rgb(79_70_229/0.2)]",
    icon: Info,
  },

  PENDING_APPROVAL: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  PARTIALLY_PAID: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  PARTIAL: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },
  PENDING_VERIFICATION: {
    variant: "secondary",
    cls: "bg-info-soft text-info shadow-[inset_0_0_0_1px_rgb(3_105_161/0.2)]",
    icon: Clock,
  },
  PENDING_PROOF: {
    variant: "secondary",
    cls: "bg-info-soft text-info shadow-[inset_0_0_0_1px_rgb(3_105_161/0.2)]",
    icon: Clock,
  },
  REVIEW: {
    variant: "secondary",
    cls: "bg-info-soft text-info shadow-[inset_0_0_0_1px_rgb(3_105_161/0.2)]",
    icon: Clock,
  },
  SENT: {
    variant: "secondary",
    cls: "bg-primary-soft text-primary shadow-[inset_0_0_0_1px_rgb(79_70_229/0.2)]",
    icon: Info,
  },
  UNPAID: { variant: "destructive", cls: "", icon: AlertTriangle },
  DUE: {
    variant: "secondary",
    cls: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_rgb(180_83_9/0.25)]",
    icon: Clock,
  },

  OVERDUE: { variant: "destructive", cls: "", icon: AlertTriangle },
  URGENT: { variant: "destructive", cls: "", icon: AlertTriangle },
  REJECTED: { variant: "destructive", cls: "", icon: AlertTriangle },
  ON_LEAVE: { variant: "destructive", cls: "", icon: AlertTriangle },
  REOPENED: { variant: "destructive", cls: "", icon: AlertTriangle },

  MAINTENANCE: { variant: "secondary", cls: "", icon: Wrench },
  CHECKED_OUT: { variant: "secondary", cls: "", icon: Info },
  INACTIVE: { variant: "secondary", cls: "", icon: Info },
  DELETED: { variant: "destructive", cls: "", icon: Trash2 },
};

export function StatusPill({ status, label, className = "" }) {
  const key = String(status || "INFO").toUpperCase();
  const cfg = PILL_CONFIG[key] || {
    variant: "secondary",
    cls: "",
    icon: Info,
  };
  const Icon = cfg.icon;
  return (
    <Badge
      variant={cfg.variant}
      className={cn(
        "h-6 whitespace-nowrap px-2.5 text-[11px] font-semibold tracking-tight",
        cfg.cls,
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label || key.replace(/_/g, " ")}</span>
    </Badge>
  );
}

export function Button({
  children,
  variant = "primary",
  loading = false,
  disabled = false,
  className = "",
  type = "button",
  ...props
}) {
  const kfVariant =
    variant === "secondary"
      ? "default"
      : variant === "danger"
        ? "destructive"
        : variant === "ghost"
          ? "ghost"
          : "primary";

  const extra =
    variant === "success"
      ? "[--button-face:#047857] [--button-ink:#ffffff]"
      : variant === "danger"
        ? "[--button-face:#E11D48] [--button-ink:#ffffff] text-white"
        : "";

  return (
    <KfButton
      type={type}
      variant={kfVariant}
      size="lg"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn("min-h-[44px] rounded-xl px-4 text-sm font-semibold", extra, className)}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </KfButton>
  );
}

/**
 * Keyframery Dialog with `presentation="auto"` (sheet on touch screens, centered dialog on desktop).
 */
export function BottomSheet({ open, onClose, title, subtitle, children }) {
  return (
    <Dialog
      open={Boolean(open)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose?.();
      }}
      presentation="auto"
    >
      <DialogBackdrop />
      <DialogContent className="max-h-[min(var(--available-height,90dvh),calc(var(--vvh,100dvh)-1.5rem))] w-full overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] [[data-keyboard-open=true]_&]:pb-[calc(1.25rem+var(--kb-height,0px))] sm:max-w-lg sm:p-6">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted-foreground/30 sm:hidden" />
        <DialogHeader className="relative mb-4 pr-10">
          <DialogTitle className="font-display text-lg font-semibold text-foreground">
            {title}
          </DialogTitle>
          {subtitle && (
            <DialogDescription className="text-xs text-muted-foreground">
              {subtitle}
            </DialogDescription>
          )}
          <DialogClose
            aria-label="Close dialog"
            className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </DialogClose>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Keyframery Drawer for slide-over Notification Center and mobile navigation panels.
 */
export function AppDrawer({
  open,
  onClose,
  title,
  subtitle,
  side = "right",
  headerExtra,
  children,
}) {
  return (
    <Drawer
      open={Boolean(open)}
      side={side}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose?.();
      }}
    >
      <DrawerContent
        className={cn(
          "flex flex-col p-0",
          side === "left" ? "w-72 max-w-[85vw]" : "w-full max-w-md"
        )}
      >
        <DrawerHeader className="flex flex-row items-center justify-between border-b border-border px-4 py-3.5 pr-12">
          <div className="min-w-0">
            <DrawerTitle className="font-display text-base font-bold text-foreground">
              {title}
            </DrawerTitle>
            {subtitle && (
              <DrawerDescription className="text-xs text-muted-foreground">
                {subtitle}
              </DrawerDescription>
            )}
          </div>
          {headerExtra && <div className="flex items-center gap-2">{headerExtra}</div>}
        </DrawerHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}

/**
 * Keyframery AlertDialog for explicit destructive or financial confirmations.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Confirm",
  variant = "danger",
  loading = false,
}) {
  return (
    <AlertDialog
      open={Boolean(open)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !loading) onClose?.();
      }}
    >
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-lg font-bold text-foreground">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm text-muted-foreground">
            {message}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-2">
          <AlertDialogClose disabled={loading} className="min-h-[44px] rounded-xl">
            Cancel
          </AlertDialogClose>
          <Button variant={variant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function LoadingState({ message = "Loading…", className = "" }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex min-h-[180px] flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-card p-6 text-center shadow-card",
        className
      )}
    >
      <Spinner size="lg" className="text-primary" />
      <p className="text-xs font-medium text-muted-foreground">{message}</p>
    </div>
  );
}

export function SkeletonCard({ lines = 3 }) {
  return (
    <KfCard className="p-5">
      <div className="space-y-3">
        <Skeleton className="h-4 w-1/3 rounded-md" />
        <div className="space-y-2">
          {Array.from({ length: lines }).map((_, idx) => (
            <Skeleton
              key={idx}
              className="h-3 rounded-md"
              style={{ width: `${90 - idx * 15}%` }}
            />
          ))}
        </div>
      </div>
    </KfCard>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <Empty className="rounded-2xl border border-dashed border-border bg-card py-10">
      <EmptyHeader>
        {Icon && (
          <EmptyMedia variant="icon">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message = "We couldn't load this right now. Please check your connection and try again.",
  onRetry,
}) {
  return (
    <Card className="border-danger/25 bg-danger-soft/50 p-6 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-danger-soft text-danger">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-sm font-bold text-foreground">{title}</h3>
      <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{message}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Try Again
        </Button>
      )}
    </Card>
  );
}
