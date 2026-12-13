import { tr } from "../../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ExternalLink, Lock, LogOut, MapPin, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GbpCatalogCard } from "../../components/GbpCatalogCard";
import { GbpMonitorCard } from "../../components/GbpMonitorCard";
import { GbpOptimizationCard } from "../../components/GbpOptimizationCard";
import { GbpProfileSyncCard } from "../../components/GbpProfileSyncCard";
import { GbpQaCard } from "../../components/GbpQaCard";
import { Badge, Button, Card, Input, Modal, Select, Spinner, Toggle, cx, errorText, useToast } from "../../components/ui";
import { api, post, put } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import type { Business, GbpLocationT, GoogleStatusT } from "../../lib/types";

interface GbpHealthCheckResult {
  ok: boolean;
  checkedAt: string;
  accountCount?: number;
  errorCode?: string;
  reconnectRequired?: boolean;
  message: string;
}

const REASONS: Record<string, string> = {
  access_denied: tr("You cancelled the Google sign-in."),
  expired: tr("The sign-in link expired. Please try again."),
  replayed: tr("That sign-in link was already used. Please start a fresh connection."),
  workspace_unavailable: tr("This workspace is archived or unavailable."),
  no_refresh_token: "Google didn't give long-term access. Remove Depioro from your Google account's third-party access and connect again.",
};

/** Connect a Google Business Profile (OAuth), verify token health, and pick the shop's location. */
export function GoogleConnectCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { setBusiness, can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const [params, setParams] = useSearchParams();
  const [picking, setPicking] = useState(false);
  const [healthResult, setHealthResult] = useState<GbpHealthCheckResult | null>(null);
  const { data: status, isLoading } = useQuery({ queryKey: ["google-status"], queryFn: () => api<GoogleStatusT>("/google/status") });
  const { data: rules } = useQuery({ queryKey: ["automations"], queryFn: () => api<{ rules: { type: string; enabled: boolean; config: { minStars?: number } }[] }>("/automations") });
  const autoReply = rules?.rules.find((r) => r.type === "REVIEW_AUTO_REPLY");

  const refresh = async () => {
    ["google-status", "ai-reviews", "ai-gposts", "ai-gmedia", "ai-google-insights", "automations"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    setBusiness(await api<Business>("/business"));
  };

  // coming back from Google's sign-in page (handled once, even when React runs effects twice in dev)
  const handled = useRef(false);
  useEffect(() => {
    const g = params.get("google");
    if (!g || handled.current) return;
    handled.current = true;
    if (g === "connected") {
      toast(tr("Google account connected ✅ Now pick your business location."));
      setPicking(true);
      refresh();
    } else toast(REASONS[params.get("reason") ?? ""] ?? `Google sign-in failed: ${params.get("reason") ?? "unknown error"}`, "error");
    setParams({ tab: "settings" }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = useMutation({
    mutationFn: () => post<{ url: string }>("/google/connect"),
    onSuccess: (r) => {
      window.location.href = r.url;
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const checkHealth = useMutation({
    mutationFn: () => post<GbpHealthCheckResult>("/google/health/check"),
    onSuccess: (res) => {
      setHealthResult(res);
      toast(res.message, res.ok ? "success" : "error");
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const disconnect = useMutation({
    mutationFn: () => post("/google/disconnect"),
    onSuccess: () => {
      setHealthResult(null);
      toast(tr("Google disconnected"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const saveRule = useMutation({
    mutationFn: (body: object) => put("/automations/REVIEW_AUTO_REPLY", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["automations"] }),
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !status) return <Spinner />;

  return (
    <>
    <Card className="space-y-4 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-white text-lg font-black shadow-sm ring-1 ring-slate-200">
            <span className="text-[#4285F4]">G</span>
          </span>
          <div>
            <h2 className="font-semibold">{tr("Google Business Profile")}</h2>
            <p className="text-xs text-slate-500">{tr("Reply to reviews, post updates and photos on Google, and see views & calls")}</p>
          </div>
        </div>
        {healthResult?.reconnectRequired ? (
          <Badge color="red">{tr("Reconnect needed")}</Badge>
        ) : status.connected ? (
          <Badge color="green">{tr("Connected")}</Badge>
        ) : status.signedIn ? (
          <Badge color="amber">{tr("Pick a location")}</Badge>
        ) : (
          <Badge>{tr("Not connected")}</Badge>
        )}
      </div>

      {!canManage && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <Lock className="size-3.5 shrink-0 text-amber-600" />
          <span>Only workspace Owners, Admins, Managers, or Marketers can connect or modify Google Business Profile settings.</span>
        </div>
      )}

      {!status.configured ? (
        <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-semibold">Server setup needed (one time, by the app owner):</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4">
            <li>Google Cloud Console → create a project → enable "My Business Account Management", "My Business Business Information", "Business Profile Performance" and "Google My Business" APIs.</li>
            <li>Request Business Profile API access for the project (Google's approval form).</li>
            <li>OAuth consent screen + OAuth client (type Web application) with redirect URI: <code className="break-all">{status.redirectUri}</code></li>
            <li>
              Put <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in <code>server/.env</code> and restart.
            </li>
          </ol>
        </div>
      ) : status.connected ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-emerald-50/60 p-3">
            <CheckCircle2 className="size-5 text-emerald-600" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{status.location?.title}</p>
              <p className="text-xs text-slate-500">
                {tr("Replies, posts and photos now go to this Google listing")}
                {status.connectedAt ? ` · Connected ${new Date(status.connectedAt).toLocaleDateString()}` : ""}
              </p>
            </div>
            {canManage && (
              <>
                <Button size="sm" variant="secondary" onClick={() => checkHealth.mutate()} loading={checkHealth.isPending}>
                  <RefreshCw className="size-3.5" /> Verify token
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setPicking(true)}>
                  <MapPin className="size-3.5" /> {tr("Change location")}
                </Button>
                <Button size="sm" variant="ghost" className="text-red-600" onClick={() => confirm(tr("Disconnect Google? Depioro will stop posting to your Google profile.")) && disconnect.mutate()} loading={disconnect.isPending}>
                  <LogOut className="size-3.5" /> {tr("Disconnect")}
                </Button>
              </>
            )}
          </div>

          {healthResult && (
            <div
              className={cx(
                "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs",
                healthResult.ok ? "border-emerald-200 bg-emerald-50/60 text-emerald-900" : "border-red-200 bg-red-50 text-red-900",
              )}
            >
              <div className="flex items-center gap-2">
                {healthResult.ok ? <ShieldCheck className="size-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="size-4 shrink-0 text-red-600" />}
                <span>
                  {healthResult.message} <span className="text-slate-500">({new Date(healthResult.checkedAt).toLocaleTimeString()})</span>
                </span>
              </div>
              {healthResult.reconnectRequired && canManage && (
                <Button size="sm" onClick={() => connect.mutate()} loading={connect.isPending}>
                  Reconnect Google
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {canManage && (
            <Button onClick={() => connect.mutate()} loading={connect.isPending}>
              {tr("Connect with Google")} <ExternalLink className="size-3.5" />
            </Button>
          )}
          {canManage && status.signedIn && (
            <Button variant="secondary" onClick={() => setPicking(true)}>
              <MapPin className="size-4" /> {tr("Pick location")}
            </Button>
          )}
          <p className="text-xs text-slate-500">{tr("Sign in with the Google account that manages your shop on Google Maps.")}</p>
        </div>
      )}

      {autoReply && (
        <div className={cx("flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4", (!status.connected || !canManage) && "opacity-60")}>
          <div>
            <p className="font-semibold">{tr("Auto-reply to good reviews")}</p>
            <p className="text-xs text-slate-500">{tr("AI replies on Google to new reviews with at least this many stars; lower ratings wait for you")}</p>
          </div>
          <div className="flex items-center gap-3">
            <Select value={autoReply.config.minStars ?? 4} disabled={!canManage || !status.connected} onChange={(e) => saveRule.mutate({ config: { minStars: Number(e.target.value) } })} className="w-28" aria-label={tr("Minimum stars")}>
              {[5, 4, 3].map((n) => (
                <option key={n} value={n}>
                  {n}{tr("★ and up")}
                </option>
              ))}
            </Select>
            <Toggle checked={autoReply.enabled} disabled={!canManage || !status.connected} onChange={(v) => saveRule.mutate({ enabled: v })} />
          </div>
        </div>
      )}

      {picking && status.signedIn && canManage && (
        <LocationPicker currentLocation={status.location?.name ?? null} onClose={() => setPicking(false)} onSaved={refresh} />
      )}
    </Card>
    <GbpMonitorCard />
    <GbpProfileSyncCard />
    <GbpOptimizationCard />
    <GbpQaCard />
    <GbpCatalogCard />
    </>
  );
}

function LocationPicker({
  currentLocation,
  onClose,
  onSaved,
}: {
  currentLocation: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const { data, isLoading, error } = useQuery({ queryKey: ["google-locations"], queryFn: () => api<GbpLocationT[]>("/google/locations") });
  const choose = useMutation({
    mutationFn: (l: GbpLocationT) => post("/google/location", { account: l.account, location: l.location, title: l.title, placeId: l.placeId, mapsUri: l.mapsUri }),
    onSuccess: () => {
      toast(tr("Location connected ✅"));
      onSaved();
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !data) return data ?? [];
    return data.filter((l) => `${l.title} ${l.address} ${l.accountName}`.toLowerCase().includes(q));
  }, [data, search]);

  return (
    <Modal open onClose={onClose} title={tr("Pick your business on Google")}>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <p className="text-sm text-red-600">{errorText(error)}</p>
      ) : !data?.length ? (
        <p className="text-sm text-slate-500">{tr("No business locations found in this Google account. Sign in with the account that manages your Google Maps listing.")}</p>
      ) : (
        <div className="space-y-3">
          {data.length > 3 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${data.length} locations by name, city, or address...`}
                className="pl-9"
              />
            </div>
          )}
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {filtered.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No locations match "{search}".</p>
            ) : (
              filtered.map((l) => {
                const isCurrent = l.location === currentLocation;
                return (
                  <button
                    key={l.location}
                    onClick={() => choose.mutate(l)}
                    disabled={choose.isPending}
                    className={cx(
                      "flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition hover:border-brand-500 hover:bg-brand-50 disabled:opacity-50",
                      isCurrent ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <MapPin className="mt-0.5 size-4 shrink-0 text-brand-600" />
                      <span>
                        <span className="block font-semibold text-slate-900">{l.title}</span>
                        <span className="block text-xs text-slate-500">{l.address || l.accountName}</span>
                      </span>
                    </div>
                    {isCurrent && <Badge color="green">Linked</Badge>}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
