import { Bell, Moon, Send, Smartphone, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";

type PushCategory =
  | "REVIEW_ALERT"
  | "LEAD_ALERT"
  | "ORDER_ALERT"
  | "SUPPORT_REPLY"
  | "SLA_WARNING"
  | "BILLING_ALERT"
  | "SYSTEM_ANNOUNCEMENT";

interface PushDevice {
  id: string;
  maskedToken: string;
  provider: "EXPO" | "FCM" | "APNS";
  platform: "ios" | "android" | "web";
  deviceLabel: string;
  lastSeenAt: string;
}

interface PushPreferences {
  enabled: boolean;
  quietHoursEnabled: boolean;
  quietStartHourIst: number;
  quietEndHourIst: number;
  categories: Record<PushCategory, boolean>;
}

interface PushState {
  devices: PushDevice[];
  preferences: PushPreferences;
  categories: PushCategory[];
  liveDispatchEnabled: boolean;
}

const CATEGORY_LABELS: Record<PushCategory, string> = {
  REVIEW_ALERT: "New Google Reviews",
  LEAD_ALERT: "Hot CRM Leads",
  ORDER_ALERT: "Online Orders",
  SUPPORT_REPLY: "Support Replies",
  SLA_WARNING: "SLA Warnings (bypasses quiet hours)",
  BILLING_ALERT: "Billing & Credits (bypasses quiet hours)",
  SYSTEM_ANNOUNCEMENT: "Product Announcements",
};

export function PushNotificationsCard() {
  const [data, setData] = useState<PushState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<PushState>("/push/devices");
      setData(res);
    } catch {
      setStatus("Could not load push notification settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updatePrefs = async (patch: Partial<PushPreferences>) => {
    if (!data) return;
    setSaving(true);
    setStatus(null);
    try {
      const res = await api<{ preferences: PushPreferences }>("/push/preferences", {
        method: "PUT",
        body: JSON.stringify(patch),
      });
      setData({ ...data, preferences: res.preferences });
      setStatus("Push preferences saved.");
    } catch {
      setStatus("Failed to save push preferences.");
    } finally {
      setSaving(false);
    }
  };

  const removeDevice = async (deviceId: string) => {
    setStatus(null);
    try {
      await api(`/push/devices/${encodeURIComponent(deviceId)}`, { method: "DELETE" });
      await load();
      setStatus("Device unregistered.");
    } catch {
      setStatus("Failed to remove device.");
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const res = await api<{ mode: string; deliverable: boolean; gateReason: string | null; summary: { accepted: number; total: number } }>(
        "/push/test",
        {
          method: "POST",
          body: JSON.stringify({
            category: "REVIEW_ALERT",
            title: "DEPIORO AI Test Alert",
            body: "Your mobile push & deep-link pipeline is ready.",
            deepLink: "/reviews",
          }),
        },
      );
      if (res.mode === "no_devices") {
        setStatus("No mobile devices registered yet — preview validated for depioro://reviews.");
      } else if (!res.deliverable) {
        setStatus(`Deferred (${res.gateReason ?? "gated"}) — payload preview verified.`);
      } else {
        setStatus(`Test push (${res.mode}): ${res.summary.accepted}/${res.summary.total} accepted.`);
      }
    } catch {
      setStatus("Failed to dispatch test push.");
    } finally {
      setTesting(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm text-slate-500">Loading push notification settings…</p>
      </div>
    );
  }

  const { preferences, devices, categories, liveDispatchEnabled } = data;

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
            <Bell className="size-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Push Notifications (Expo / FCM / APNs)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Mode: {liveDispatchEnabled ? "Live Expo Push Dispatch" : "Sandbox / Dry-Run"} · {devices.length} registered device(s)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void sendTest()}
          disabled={testing}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          <Send className="size-3.5" />
          {testing ? "Testing…" : "Send Test Push"}
        </button>
      </div>

      {status && (
        <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {status}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-700">
          <span className="text-sm font-medium text-slate-800 dark:text-slate-100">Enable Push Alerts</span>
          <input
            type="checkbox"
            checked={preferences.enabled}
            disabled={saving}
            onChange={(e) => void updatePrefs({ enabled: e.target.checked })}
            className="size-4 accent-indigo-600"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-700">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-100">
            <Moon className="size-3.5 text-indigo-500" />
            Quiet Hours ({preferences.quietStartHourIst}:00–{preferences.quietEndHourIst}:00 IST)
          </span>
          <input
            type="checkbox"
            checked={preferences.quietHoursEnabled}
            disabled={saving}
            onChange={(e) => void updatePrefs({ quietHoursEnabled: e.target.checked })}
            className="size-4 accent-indigo-600"
          />
        </label>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {categories.map((cat) => (
          <label
            key={cat}
            className="flex cursor-pointer items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70"
          >
            <span className="font-medium text-slate-700 dark:text-slate-200">{CATEGORY_LABELS[cat]}</span>
            <input
              type="checkbox"
              checked={preferences.categories[cat]}
              disabled={saving || !preferences.enabled}
              onChange={(e) =>
                void updatePrefs({
                  categories: { ...preferences.categories, [cat]: e.target.checked },
                })
              }
              className="size-3.5 accent-indigo-600"
            />
          </label>
        ))}
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Registered Devices</p>
        {devices.length === 0 ? (
          <p className="text-xs text-slate-500">No devices registered yet. Open the DEPIORO mobile app to register a push token.</p>
        ) : (
          <ul className="space-y-2">
            {devices.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="size-4 shrink-0 text-slate-400" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                      {d.deviceLabel} <span className="font-normal text-slate-400">· {d.provider}/{d.platform}</span>
                    </p>
                    <p className="truncate font-mono text-[11px] text-slate-500">{d.maskedToken}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void removeDevice(d.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                  aria-label={`Remove ${d.deviceLabel}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
