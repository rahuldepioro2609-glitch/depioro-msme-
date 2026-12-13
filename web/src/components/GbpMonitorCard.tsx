import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, CheckCircle2, Copy, Globe2, Info, MapPin, RefreshCw, ShieldAlert } from "lucide-react";
import { Badge, Button, Card, Spinner, cx, useToast } from "./ui";
import { api } from "../lib/api";

interface GbpAlert {
  code: string;
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
}

interface LocationHealthReport {
  businessId: string;
  name: string;
  branchLabel: string | null;
  city: string | null;
  connected: boolean;
  signedIn: boolean;
  gbpLocationTitle: string | null;
  score: number;
  status: "HEALTHY" | "ATTENTION" | "AT_RISK";
  alerts: GbpAlert[];
  metrics: {
    recentPosts30d: number;
    failedPosts: number;
    mediaCount: number;
    failedMedia: number;
    unansweredQuestions: number;
    unrepliedReviews: number;
    activeProducts: number;
  };
}

interface MonitorResponse {
  activeBusinessId: string;
  checkedAt: string;
  portfolio: {
    totalLocations: number;
    connectedCount: number;
    healthyCount: number;
    attentionCount: number;
    atRiskCount: number;
    averageScore: number;
    criticalAlerts: number;
    warningAlerts: number;
  };
  locations: LocationHealthReport[];
  activeAlerts: GbpAlert[];
  citations: {
    napReady: boolean;
    missingFields: string[];
    canonicalNap: {
      name: string;
      phone: string;
      address: string;
      category: string;
      website: string;
    };
    copySnippet: string;
    directories: Array<{
      id: string;
      name: string;
      priority: "HIGH" | "MEDIUM";
      status: "LINKED" | "READY_TO_LIST" | "NEEDS_NAP";
      hint: string;
    }>;
  };
}

export function GbpMonitorCard() {
  const toast = useToast();
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["google-monitor"],
    queryFn: () => api<MonitorResponse>("/google/monitor"),
  });

  const copyNap = async () => {
    if (!data?.citations.copySnippet) return;
    try {
      await navigator.clipboard.writeText(data.citations.copySnippet);
      toast("Canonical NAP copied to clipboard", "success");
    } catch {
      toast("Could not copy to clipboard", "error");
    }
  };

  if (isLoading || !data) {
    return (
      <Card className="p-5 lg:col-span-2">
        <Spinner />
      </Card>
    );
  }

  const { portfolio, locations, activeAlerts, citations } = data;
  const scoreColor = portfolio.averageScore >= 75 ? "green" : portfolio.averageScore >= 45 ? "amber" : "red";

  return (
    <Card className="space-y-5 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
            <Activity className="size-5" />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900">Multi-Location Health Monitor &amp; Citation Checklist</h3>
            <p className="text-xs text-slate-500">
              Live GBP operational health across all your branches, verification alerts, and Indian local directory NAP checklist
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge color={scoreColor}>Avg Health {portfolio.averageScore}/100</Badge>
          <Button size="sm" variant="secondary" onClick={() => refetch()} loading={isFetching}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        </div>
      </div>

      {/* Portfolio KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <p className="text-[11px] font-medium text-slate-500">Branches Monitored</p>
          <p className="mt-0.5 text-lg font-bold text-slate-900">{portfolio.totalLocations}</p>
          <p className="text-[11px] text-slate-500">{portfolio.connectedCount} linked to Google</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
          <p className="text-[11px] font-medium text-emerald-700">Healthy Branches</p>
          <p className="mt-0.5 text-lg font-bold text-emerald-900">{portfolio.healthyCount}</p>
          <p className="text-[11px] text-emerald-700">Score 75+ &amp; no criticals</p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/50 p-3">
          <p className="text-[11px] font-medium text-red-700">Critical Alerts</p>
          <p className="mt-0.5 text-lg font-bold text-red-900">{portfolio.criticalAlerts}</p>
          <p className="text-[11px] text-red-700">{portfolio.atRiskCount} branch{portfolio.atRiskCount === 1 ? "" : "es"} at risk</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
          <p className="text-[11px] font-medium text-amber-800">Warnings</p>
          <p className="mt-0.5 text-lg font-bold text-amber-900">{portfolio.warningAlerts}</p>
          <p className="text-[11px] text-amber-800">Reviews, Q&amp;A, media &amp; NAP</p>
        </div>
      </div>

      {/* Active Branch Alerts */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active Branch Verification &amp; Queue Alerts</h4>
        {activeAlerts.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span>No active GBP alerts — your listing connection, NAP details, posts, media, Q&amp;A, and reviews are all in good shape.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {activeAlerts.map((a) => (
              <div
                key={a.code}
                className={cx(
                  "flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs",
                  a.severity === "critical"
                    ? "border-red-200 bg-red-50/70 text-red-900"
                    : a.severity === "warning"
                      ? "border-amber-200 bg-amber-50/70 text-amber-900"
                      : "border-slate-200 bg-slate-50 text-slate-800",
                )}
              >
                {a.severity === "critical" ? (
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-red-600" />
                ) : a.severity === "warning" ? (
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                ) : (
                  <Info className="mt-0.5 size-4 shrink-0 text-slate-500" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{a.title}</p>
                  <p className="opacity-85">{a.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Multi-Location Breakdown */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          All Accessible Locations ({locations.length})
        </h4>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {locations.map((loc) => {
            const isActive = loc.businessId === data.activeBusinessId;
            const badgeColor = loc.status === "HEALTHY" ? "green" : loc.status === "ATTENTION" ? "amber" : "red";
            return (
              <div key={loc.businessId} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <MapPin className="size-4 shrink-0 text-brand-600" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-slate-900">{loc.name}</span>
                      {loc.branchLabel && <Badge>{loc.branchLabel}</Badge>}
                      {isActive && <Badge color="brand">Active</Badge>}
                    </div>
                    <p className="text-xs text-slate-500">
                      {loc.gbpLocationTitle || (loc.connected ? "Connected" : "Not linked")}
                      {loc.city ? ` · ${loc.city}` : ""}
                      {" · "}
                      {loc.metrics.recentPosts30d} posts (30d), {loc.metrics.mediaCount} photos, {loc.metrics.unrepliedReviews} unreplied reviews
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-24">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                      <span>Score</span>
                      <span>{loc.score}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cx(
                          "h-full rounded-full",
                          loc.status === "HEALTHY" ? "bg-emerald-500" : loc.status === "ATTENTION" ? "bg-amber-500" : "bg-red-500",
                        )}
                        style={{ width: `${loc.score}%` }}
                      />
                    </div>
                  </div>
                  <Badge color={badgeColor}>{loc.status.replace("_", " ")}</Badge>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Indian Local Directory Citation Checklist */}
      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe2 className="size-4 text-brand-600" />
            <h4 className="text-sm font-semibold text-slate-900">Indian Local Citation &amp; NAP Consistency Checklist</h4>
          </div>
          <div className="flex items-center gap-2">
            <Badge color={citations.napReady ? "green" : "amber"}>
              {citations.napReady ? "Canonical NAP Ready" : `Missing: ${citations.missingFields.join(", ")}`}
            </Badge>
            <Button size="sm" variant="secondary" onClick={copyNap}>
              <Copy className="size-3.5" /> Copy NAP
            </Button>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {citations.directories.map((dir) => (
            <div key={dir.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-900">{dir.name}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    {dir.priority}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">{dir.hint}</p>
              </div>
              <Badge color={dir.status === "LINKED" ? "green" : dir.status === "READY_TO_LIST" ? "brand" : "amber"}>
                {dir.status === "LINKED" ? "Linked" : dir.status === "READY_TO_LIST" ? "Ready" : "Needs NAP"}
              </Badge>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
