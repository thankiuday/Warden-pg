"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createLocalStorage, createPreference } from "@ui-sdk/core";
import { OverlayHost } from "@ui-sdk/react/overlays";
import { Preferences, usePreference } from "@ui-sdk/react/preferences";
import { ToastRegion, toast } from "@/components/keyframery/toast";
import { WifiOff } from "lucide-react";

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
    if (typeof window === "undefined") return undefined;

    const root = document.documentElement;
    const NON_TEXT_INPUT_TYPES = new Set([
      "button",
      "checkbox",
      "color",
      "file",
      "hidden",
      "image",
      "radio",
      "range",
      "reset",
      "submit",
    ]);

    const isTextEntryElement = (el) => {
      if (!el || el.nodeType !== 1) return false;
      if (el.isContentEditable) return true;
      const tag = el.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT") return true;
      if (tag === "INPUT") {
        const type = (el.getAttribute("type") || "text").toLowerCase();
        return !NON_TEXT_INPUT_TYPES.has(type);
      }
      return false;
    };

    let focusOutTimer = null;
    let scrollTimer = null;

    const ensureFocusedVisible = () => {
      const active = document.activeElement;
      if (!isTextEntryElement(active)) return;
      const vv = window.visualViewport;
      const visibleHeight = vv ? vv.height : window.innerHeight;
      const headerEl = document.querySelector("header");
      const topBound = headerEl ? headerEl.getBoundingClientRect().bottom + 12 : 68;
      const bottomBound = visibleHeight - 20;
      const rect = active.getBoundingClientRect();

      if (rect.bottom > bottomBound || rect.top < topBound) {
        active.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
      }
    };

    const syncViewportMetrics = () => {
      const vv = window.visualViewport;
      const vvHeight = vv ? Math.round(vv.height) : window.innerHeight;
      const offsetTop = vv ? Math.round(vv.offsetTop) : 0;
      const kbHeight = Math.max(0, Math.round(window.innerHeight - (vvHeight + offsetTop)));
      const isMobile = window.matchMedia?.("(max-width: 1023px)").matches ?? false;
      const isFocused = isTextEntryElement(document.activeElement);
      const isOpen = isMobile && (kbHeight > 120 || isFocused);

      root.style.setProperty("--vvh", `${vvHeight}px`);
      root.style.setProperty("--kb-height", `${kbHeight}px`);

      if (isOpen) {
        root.setAttribute("data-keyboard-open", "true");
      } else {
        root.removeAttribute("data-keyboard-open");
      }
    };

    const onFocusIn = (e) => {
      if (focusOutTimer) {
        clearTimeout(focusOutTimer);
        focusOutTimer = null;
      }
      if (!isTextEntryElement(e.target)) return;
      syncViewportMetrics();
      if (window.matchMedia?.("(max-width: 1023px)").matches) {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(ensureFocusedVisible, 200);
      }
    };

    const onFocusOut = () => {
      clearTimeout(focusOutTimer);
      focusOutTimer = setTimeout(syncViewportMetrics, 80);
    };

    const onViewportChange = () => {
      syncViewportMetrics();
      if (
        window.matchMedia?.("(max-width: 1023px)").matches &&
        isTextEntryElement(document.activeElement)
      ) {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(ensureFocusedVisible, 80);
      }
    };

    syncViewportMetrics();
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    window.visualViewport?.addEventListener("resize", onViewportChange);
    window.visualViewport?.addEventListener("scroll", onViewportChange);
    window.addEventListener("resize", onViewportChange);

    return () => {
      clearTimeout(focusOutTimer);
      clearTimeout(scrollTimer);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
      window.visualViewport?.removeEventListener("scroll", onViewportChange);
      window.removeEventListener("resize", onViewportChange);
      root.removeAttribute("data-keyboard-open");
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--kb-height");
    };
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
            className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-warning px-4 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] text-xs font-semibold text-white"
          >
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>Offline mode — Financial actions &amp; verification require connectivity.</span>
          </div>
        )}

        {children}

        <ToastRegion
          aria-label="Notifications"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-[60] m-0 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 lg:bottom-5 [html[data-sticky-bar=true]_&]:bottom-[calc(8.5rem+env(safe-area-inset-bottom))]"
        />
      </ToastContext.Provider>
    </Preferences>
  );
}
