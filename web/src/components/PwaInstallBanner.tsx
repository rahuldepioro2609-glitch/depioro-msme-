import { Download, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  isInstallPromptDismissed,
  isIosSafari,
  isStandalonePwa,
  markInstallPromptDismissed,
  type BeforeInstallPromptEvent,
} from "../lib/pwa";

export function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [updateReg, setUpdateReg] = useState<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    const onUpdate = (e: Event) => {
      const reg = (e as CustomEvent<ServiceWorkerRegistration>).detail;
      if (reg) setUpdateReg(reg);
    };
    window.addEventListener("depioro:pwa-update", onUpdate);

    if (isStandalonePwa()) {
      return () => {
        window.removeEventListener("depioro:pwa-update", onUpdate);
      };
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      if (!isInstallPromptDismissed()) {
        setDeferredPrompt(e as BeforeInstallPromptEvent);
      }
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setShowIosHint(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    if (isIosSafari() && !isInstallPromptDismissed()) {
      setShowIosHint(true);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("depioro:pwa-update", onUpdate);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    if (choice.outcome === "dismissed") {
      markInstallPromptDismissed();
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    markInstallPromptDismissed();
    setDeferredPrompt(null);
    setShowIosHint(false);
  };

  const handleApplyUpdate = () => {
    updateReg?.waiting?.postMessage({ type: "SKIP_WAITING" });
    window.location.reload();
  };

  if (updateReg) {
    return (
      <div
        role="status"
        className="no-print fixed left-3 right-3 top-16 z-[65] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-950 px-4 py-3 text-xs font-medium text-white shadow-xl sm:bottom-6 sm:left-6 sm:right-auto sm:top-auto"
      >
        <RefreshCw className="size-4 shrink-0 text-indigo-300" />
        <span className="flex-1">A new version of DEPIORO AI is ready.</span>
        <button
          type="button"
          onClick={handleApplyUpdate}
          className="rounded-full bg-indigo-500 px-3 py-1 font-bold text-white hover:bg-indigo-400"
        >
          Reload
        </button>
      </div>
    );
  }

  if (!deferredPrompt && !showIosHint) return null;

  return (
    <div
      role="region"
      aria-label="Install DEPIORO AI"
      className="no-print fixed left-3 right-3 top-16 z-[64] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:bottom-6 sm:left-6 sm:right-auto sm:top-auto"
    >
      <div className="flex min-w-0 items-center gap-3">
        <img src="/brand/pwa-192.png" alt="DEPIORO AI" className="size-9 shrink-0 rounded-xl" />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">Install DEPIORO AI</p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {showIosHint
              ? "Tap Share, then “Add to Home Screen”"
              : "Faster access & offline support from your home screen"}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {deferredPrompt && (
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500"
          >
            <Download className="size-3.5" />
            Install
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
