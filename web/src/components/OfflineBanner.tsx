import { Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

export function OfflineBanner() {
  const [online, setOnline] = useState<boolean>(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    let timer: number | undefined;
    const onOffline = () => {
      window.clearTimeout(timer);
      setJustReconnected(false);
      setOnline(false);
    };
    const onOnline = () => {
      setOnline(true);
      setJustReconnected(true);
      timer = window.setTimeout(() => setJustReconnected(false), 3000);
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  if (online && !justReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={
        online
          ? "no-print fixed left-1/2 top-16 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-lg sm:bottom-6 sm:top-auto"
          : "no-print sticky top-0 z-[70] flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-xs font-semibold text-amber-950 shadow-sm"
      }
    >
      {online ? (
        <>
          <Wifi className="size-3.5 shrink-0" />
          <span>Back online — synced and ready</span>
        </>
      ) : (
        <>
          <WifiOff className="size-3.5 shrink-0" />
          <span>You&rsquo;re offline — changes may not save until your internet reconnects</span>
        </>
      )}
    </div>
  );
}
