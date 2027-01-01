"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createLocalStorage, createPreference } from "@ui-sdk/core";
import { OverlayHost } from "@ui-sdk/react/overlays";
import { Preferences, usePreference } from "@ui-sdk/react/preferences";
import { ToastRegion, toast } from "@/components/keyframery/toast";
import { Download, WifiOff, X } from "lucide-react";

export const uiDensityPreference = createPreference({
  values: ["comfortable", "compact"],
  defaultValue: "comfortable",
  attribute: "data-ui-density",
  storage: createLocalStorage("warden-pg-density"),
});

const ToastContext = createContext({
  showToast: () => {},
  isOnline: true,
  canInstall: false,
  promptInstall: async () => {},
  dismissInstall: () => {},
  isIosInstallable: false,
});

export function useToast() {
  return useContext(ToastContext);
}

export function useUIPreferences() {
  return usePreference(uiDensityPreference);
}

export function UIProvider({ children }) {
  const [isOnline, setIsOnline] = useState(true);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [isIosInstallable, setIsIosInstallable] = useState(false);

  const showToast = useCallback((message, type = "success", options = {}) => {
    const title = String(message || "");
    if (type === "error") {
      return toast.error(title, { duration: 4000, ...options });
    }
    if (type === "warning") {
      return toast.warning(title, { duration: 3500, ...options });
    }
    if (type === "info") {
      return toast.info(title, { duration: 3200, ...options });
    }
    return toast.success(title, { duration: 3000, ...options });
  }, []);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => {
      setIsOnline(true);
      toast.success("Back online", { duration: 2200 });
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      window.navigator?.standalone === true;
    const ua = window.navigator.userAgent || "";
    const isIos = /iphone|ipad|ipod/i.test(ua) && !isStandalone;
    setIsIosInstallable(isIos);

    try {
      if (localStorage.getItem("warden-pg-install-dismissed") === "1") {
        setInstallDismissed(true);
      }
    } catch {
      // ignore storage errors
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    // In local dev, unregister any stale Service Worker so HMR chunks are always fresh
    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => regs.forEach((r) => r.unregister()))
        .catch(() => {});
      return;
    }

    const showUpdateToast = (worker) => {
      toast.info("New version available — Refresh", {
        duration: Infinity,
        description: "A new version of Warden PG is ready.",
        action: {
          label: "Refresh",
          onAction: () => {
            if (worker) {
              worker.postMessage({ type: "SKIP_WAITING" });
            } else {
              window.location.reload();
            }
          },
        },
      });
    };

    let regRef = null;
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        regRef = reg;
        if (reg.waiting) {
          showUpdateToast(reg.waiting);
        }
        reg.addEventListener("updatefound", () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              showUpdateToast(newWorker);
            }
          });
        });
      })
      .catch(() => {});

    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    const onControllerChange = () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const checkHealth = () => {
      if (regRef) regRef.update().catch(() => {});
    };
    const interval = setInterval(checkHealth, 5 * 60 * 1000);

    return () => {
      clearInterval(interval);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice.catch(() => {});
    setDeferredPrompt(null);
  }, [deferredPrompt]);

  const dismissInstall = useCallback(() => {
    setInstallDismissed(true);
    try {
      localStorage.setItem("warden-pg-install-dismissed", "1");
    } catch {
      // ignore
    }
  }, []);

  const contextValue = useMemo(
    () => ({
      showToast,
      isOnline,
      canInstall: Boolean(deferredPrompt) && !installDismissed,
      promptInstall,
      dismissInstall,
      isIosInstallable: isIosInstallable && !installDismissed,
    }),
    [showToast, isOnline, deferredPrompt, installDismissed, promptInstall, dismissInstall, isIosInstallable]
  );

  return (
    <Preferences preferences={[uiDensityPreference]}>
      <ToastContext.Provider value={contextValue}>
        <OverlayHost />

        {!isOnline && (
          <div
            role="status"
            className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-warning px-4 py-2 text-xs font-semibold text-white"
          >
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>Offline mode — Financial actions &amp; verification require connectivity.</span>
          </div>
        )}

        {Boolean(deferredPrompt) && !installDismissed && (
          <div className="border-b border-primary/15 bg-primary-soft/80 px-4 py-2 text-xs text-foreground lg:pl-[240px]">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 sm:gap-3">
              <span className="min-w-0 font-medium">
                Install <strong>Warden PG</strong> on your home screen for quick app access.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={promptInstall}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover sm:min-h-[36px]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Install
                </button>
                <button
                  type="button"
                  aria-label="Dismiss install banner"
                  onClick={dismissInstall}
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-surface/80 hover:text-foreground sm:h-9 sm:w-9"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}

        {children}

        <ToastRegion
          aria-label="Notifications"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-[60] m-0 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 lg:bottom-5 [html[data-wardoo-fab=true]_&]:bottom-[calc(8.75rem+env(safe-area-inset-bottom))] [html[data-wardoo-fab=true]_&]:lg:bottom-[5.5rem]"
        />
      </ToastContext.Provider>
    </Preferences>
  );
}
