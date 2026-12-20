import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Info, Megaphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { cx } from "./ui";

interface MaintenanceBanner {
  enabled: boolean;
  title: string;
  message: string;
  severity: "WARNING" | "CRITICAL";
  allowDismiss: boolean;
  updatedAt: string;
}

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  severity: "INFO" | "SUCCESS" | "WARNING" | "CRITICAL";
  ctaLabel: string;
  ctaUrl: string;
  dismissible: boolean;
}

interface PublicNoticesResponse {
  maintenance: MaintenanceBanner | null;
  announcements: AnnouncementItem[];
}

const DISMISS_STORAGE_KEY = "depioro_dismissed_notices_v1";

function loadDismissed(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((v) => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function PlatformBannerBar() {
  const [dismissed, setDismissed] = useState<Set<string>>(() => loadDismissed());

  useEffect(() => {
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, JSON.stringify(Array.from(dismissed)));
    } catch {
      // ignore storage quota errors
    }
  }, [dismissed]);

  const noticesQ = useQuery({
    queryKey: ["public-announcements"],
    queryFn: () => api<PublicNoticesResponse>("/support/announcements"),
    staleTime: 60_000,
    refetchInterval: 120_000,
  });

  function dismiss(id: string) {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }

  const maintenance = noticesQ.data?.maintenance;
  const announcements = (noticesQ.data?.announcements ?? []).filter(
    (a) => !a.dismissible || !dismissed.has(a.id),
  );

  const showMaintenance =
    Boolean(maintenance) && (!maintenance?.allowDismiss || !dismissed.has(`maint:${maintenance.updatedAt}`));

  if (!showMaintenance && announcements.length === 0) return null;

  const topAnnouncement = announcements[0];

  return (
    <div className="space-y-1.5">
      {showMaintenance && maintenance && (
        <div
          role="alert"
          className={cx(
            "flex items-center gap-3 px-4 py-2 text-xs font-medium sm:px-6",
            maintenance.severity === "CRITICAL"
              ? "bg-red-600 text-white"
              : "bg-amber-500 text-slate-950",
          )}
        >
          <AlertTriangle className="size-4 shrink-0" />
          <div className="min-w-0 flex-1 truncate">
            <span className="font-bold">{maintenance.title}:</span> {maintenance.message}
          </div>
          {maintenance.allowDismiss && (
            <button
              type="button"
              aria-label="Dismiss maintenance banner"
              onClick={() => dismiss(`maint:${maintenance.updatedAt}`)}
              className="rounded-full p-1 hover:bg-black/10"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}

      {!showMaintenance && topAnnouncement && (
        <div
          role="status"
          className={cx(
            "flex items-center gap-3 border-b px-4 py-2 text-xs font-medium sm:px-6",
            topAnnouncement.severity === "CRITICAL" && "border-red-200 bg-red-50 text-red-900",
            topAnnouncement.severity === "WARNING" && "border-amber-200 bg-amber-50 text-amber-900",
            topAnnouncement.severity === "SUCCESS" && "border-emerald-200 bg-emerald-50 text-emerald-900",
            topAnnouncement.severity === "INFO" && "border-brand-200 bg-brand-50 text-brand-900",
          )}
        >
          {topAnnouncement.severity === "CRITICAL" || topAnnouncement.severity === "WARNING" ? (
            <Megaphone className="size-4 shrink-0" />
          ) : topAnnouncement.severity === "SUCCESS" ? (
            <CheckCircle2 className="size-4 shrink-0" />
          ) : (
            <Info className="size-4 shrink-0" />
          )}
          <div className="min-w-0 flex-1 truncate">
            <span className="font-bold">{topAnnouncement.title}:</span> {topAnnouncement.message}
          </div>
          {topAnnouncement.ctaLabel && topAnnouncement.ctaUrl && (
            topAnnouncement.ctaUrl.startsWith("/") ? (
              <Link
                to={topAnnouncement.ctaUrl}
                className="shrink-0 rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-bold underline-offset-2 hover:underline"
              >
                {topAnnouncement.ctaLabel}
              </Link>
            ) : (
              <a
                href={topAnnouncement.ctaUrl}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-bold underline-offset-2 hover:underline"
              >
                {topAnnouncement.ctaLabel}
              </a>
            )
          )}
          {topAnnouncement.dismissible && (
            <button
              type="button"
              aria-label="Dismiss announcement"
              onClick={() => dismiss(topAnnouncement.id)}
              className="rounded-full p-1 hover:bg-black/10"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
