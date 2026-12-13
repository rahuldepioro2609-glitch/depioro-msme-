import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, History, Laptop, LogOut, RefreshCw, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { Badge, Button, Card, Skeleton, errorText, useToast } from "./ui";
import { api, del, post } from "../lib/api";

interface SessionItem {
  id: string;
  deviceLabel: string;
  ip: string | null;
  lastUsedAt: string;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

interface SessionsResponse {
  sessions: SessionItem[];
  total: number;
}

interface SecurityEventItem {
  id: string;
  action: string;
  ip: string | null;
  createdAt: string;
}

const EVENT_LABELS: Record<string, { label: string; warn?: boolean }> = {
  AUTH_LOGIN_FAILED: { label: "Failed password sign-in attempt", warn: true },
  AUTH_LOGIN_LOCKED: { label: "Account temporarily locked after failed attempts", warn: true },
  AUTH_OTP_FAILED: { label: "Failed OTP verification attempt", warn: true },
  AUTH_OTP_LOCKED: { label: "Phone OTP login temporarily locked", warn: true },
  AUTH_TOKEN_REUSE_DETECTED: { label: "Suspicious session token reuse blocked", warn: true },
  AUTH_PASSWORD_RESET: { label: "Password reset completed" },
  AUTH_GOOGLE_LOGIN: { label: "Signed in with Google" },
  AUTH_GOOGLE_LINKED: { label: "Google account linked for sign-in" },
  AUTH_2FA_ENABLED: { label: "Two-factor authentication enabled" },
  AUTH_2FA_DISABLED: { label: "Two-factor authentication disabled", warn: true },
  AUTH_2FA_RECOVERY_USED: { label: "Signed in using a 2FA recovery code", warn: true },
  AUTH_REVOKE_OTHER_SESSIONS: { label: "Signed out other devices" },
  AUTH_REVOKE_ALL_SESSIONS: { label: "Signed out all devices" },
};

function relativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function isMobileDevice(label: string): boolean {
  return /iOS|Android|Mobile/i.test(label);
}

export function ActiveSessionsCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["auth-sessions"],
    queryFn: () => api<SessionsResponse>("/auth/sessions"),
  });

  const { data: secData } = useQuery({
    queryKey: ["auth-security-events"],
    queryFn: () => api<{ events: SecurityEventItem[] }>("/auth/security-events"),
  });

  const revokeOne = useMutation({
    mutationFn: (id: string) => del(`/auth/sessions/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["auth-sessions"] });
      toast("Device signed out");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const revokeOthers = useMutation({
    mutationFn: () => post<{ ok: boolean; revokedCount: number }>("/auth/sessions/revoke-others", { includeCurrent: false }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["auth-sessions"] });
      qc.invalidateQueries({ queryKey: ["auth-security-events"] });
      toast(res.revokedCount > 0 ? `Signed out ${res.revokedCount} other device${res.revokedCount > 1 ? "s" : ""}` : "No other active sessions");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const sessions = data?.sessions ?? [];
  const otherCount = sessions.filter((s) => !s.current).length;
  const securityEvents = secData?.events ?? [];

  return (
    <Card className="mt-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <ShieldCheck className="size-5" />
          </div>
          <div>
            <h2 className="font-semibold text-slate-900">Security &amp; Active Devices</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Protected by HttpOnly rotating refresh cookies, CSRF tokens, and 15-minute access JWTs.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => refetch()} disabled={isFetching} aria-label="Refresh sessions">
            <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
          {otherCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              loading={revokeOthers.isPending}
              onClick={() => revokeOthers.mutate()}
            >
              <LogOut className="size-4" /> Sign out other devices ({otherCount})
            </Button>
          )}
        </div>
      </div>

      <div className="mt-4 divide-y divide-slate-100">
        {isLoading ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : sessions.length === 0 ? (
          <p className="py-4 text-sm text-slate-500">
            No rotating sessions recorded yet. Sign out and sign back in to activate device-level session tracking.
          </p>
        ) : (
          sessions.map((s) => {
            const Mobile = isMobileDevice(s.deviceLabel);
            return (
              <div key={s.id} className="flex items-center justify-between gap-3 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                    {Mobile ? <Smartphone className="size-4" /> : <Laptop className="size-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-slate-900">{s.deviceLabel}</span>
                      {s.current && <Badge color="green">This device</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {s.ip ? `${s.ip} · ` : ""}Active {relativeTime(s.lastUsedAt)} · Signed in {new Date(s.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                {!s.current && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => revokeOne.mutate(s.id)}
                    disabled={revokeOne.isPending}
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="size-4" /> Revoke
                  </Button>
                )}
              </div>
            );
          })
        )}
      </div>

      {securityEvents.length > 0 && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="mb-2.5 flex items-center gap-2">
            <History className="size-4 text-slate-500" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Recent Security Activity</h3>
          </div>
          <div className="space-y-2">
            {securityEvents.slice(0, 6).map((ev) => {
              const info = EVENT_LABELS[ev.action] ?? { label: ev.action.replace(/^AUTH_/, "").replace(/_/g, " ") };
              return (
                <div key={ev.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50/80 px-3 py-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    {info.warn ? (
                      <AlertTriangle className="size-3.5 shrink-0 text-amber-600" />
                    ) : (
                      <ShieldCheck className="size-3.5 shrink-0 text-emerald-600" />
                    )}
                    <span className="truncate font-medium text-slate-700">{info.label}</span>
                  </div>
                  <span className="shrink-0 text-slate-400">
                    {ev.ip ? `${ev.ip} · ` : ""}{relativeTime(ev.createdAt)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}
