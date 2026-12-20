import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Download,
  Eye,
  Play,
  ShieldAlert,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, Spinner, cx, errorText, useToast } from "./ui";
import { api, post, put, downloadFromApi } from "../lib/api";

type WatchdogCadence = "DAILY" | "WEEKLY";

interface WatchdogAlert {
  id: string;
  type: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  competitorName: string;
  title: string;
  evidence: string;
  counterMoveTitle: string;
  counterMoveAction: string;
  toolKey: string;
  status: "OPEN" | "COUNTERED" | "DISMISSED";
  orchestratorProposalId?: string;
  createdAt: string;
}

interface WatchdogResponse {
  config: {
    enabled: boolean;
    cadence: WatchdogCadence;
    reviewGapThreshold: number;
    ratingGapThreshold: number;
    notifyOnCritical: boolean;
    autoQueueCounterMoves: boolean;
    lastScanAt: string | null;
  };
  summary: {
    defenseScore: number;
    grade: string;
    openAlerts: number;
    criticalAlerts: number;
    counteredCount: number;
    dismissedCount: number;
    totalScans: number;
  };
  liveSnapshot: {
    threatLevel: "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
    rivalsAnalyzed: number;
    yourRating: number;
    yourReviewCount: number;
    topRival: { name: string; rating: number; reviewCount: number; photoCount: number } | null;
  };
  alerts: WatchdogAlert[];
}

function severityBadge(sev: WatchdogAlert["severity"]): string {
  if (sev === "CRITICAL") return "bg-rose-100 text-rose-700";
  if (sev === "HIGH") return "bg-amber-100 text-amber-800";
  return "bg-sky-100 text-sky-700";
}

function threatColor(level: WatchdogResponse["liveSnapshot"]["threatLevel"]): string {
  if (level === "CRITICAL") return "text-rose-600";
  if (level === "HIGH") return "text-amber-600";
  if (level === "MODERATE") return "text-sky-600";
  return "text-emerald-600";
}

export function CompetitorWatchdogAgentCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["agent-watchdog"],
    queryFn: () => api<WatchdogResponse>("/agents/watchdog"),
  });

  const [enabled, setEnabled] = useState(true);
  const [cadence, setCadence] = useState<WatchdogCadence>("WEEKLY");
  const [reviewGapThreshold, setReviewGapThreshold] = useState(20);
  const [ratingGapThreshold, setRatingGapThreshold] = useState(0.2);
  const [notifyOnCritical, setNotifyOnCritical] = useState(true);
  const [autoQueueCounterMoves, setAutoQueueCounterMoves] = useState(false);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.config.enabled);
    setCadence(data.config.cadence);
    setReviewGapThreshold(data.config.reviewGapThreshold);
    setRatingGapThreshold(data.config.ratingGapThreshold);
    setNotifyOnCritical(data.config.notifyOnCritical);
    setAutoQueueCounterMoves(data.config.autoQueueCounterMoves);
  }, [data]);

  const saveConfig = useMutation({
    mutationFn: () =>
      put("/agents/watchdog/config", {
        enabled,
        cadence,
        reviewGapThreshold,
        ratingGapThreshold,
        notifyOnCritical,
        autoQueueCounterMoves,
      }),
    onSuccess: () => {
      toast("Competitor Watchdog policy saved.");
      qc.invalidateQueries({ queryKey: ["agent-watchdog"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runScan = useMutation({
    mutationFn: () => post<{ run: { newAlertsCount: number; defenseScore: number; threatLevel: string } }>("/agents/watchdog/scan", {}),
    onSuccess: (res) => {
      toast(
        res.run.newAlertsCount > 0
          ? `Watchdog scan found ${res.run.newAlertsCount} new rival alert(s) (Defense ${res.run.defenseScore}/100).`
          : `Watchdog scan complete — no new rival threats (Defense ${res.run.defenseScore}/100).`,
      );
      qc.invalidateQueries({ queryKey: ["agent-watchdog"] });
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const counterAlert = useMutation({
    mutationFn: (alertId: string) =>
      post<{ autoApproved: boolean }>(`/agents/watchdog/alerts/${alertId}/counter`, {}),
    onSuccess: (res) => {
      toast(
        res.autoApproved
          ? "Counter-move auto-executed via Agent Orchestrator."
          : "Counter-move queued in Agent Orchestrator Approval Gate.",
      );
      qc.invalidateQueries({ queryKey: ["agent-watchdog"] });
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const dismissAlert = useMutation({
    mutationFn: (alertId: string) => post(`/agents/watchdog/alerts/${alertId}/dismiss`, {}),
    onSuccess: () => {
      toast("Alert dismissed.");
      qc.invalidateQueries({ queryKey: ["agent-watchdog"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) {
    return (
      <Card className="flex min-h-[260px] items-center justify-center p-6">
        <Spinner />
      </Card>
    );
  }

  const { summary, liveSnapshot, alerts } = data;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Defense Score</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {summary.defenseScore}/100 <span className="text-xs font-semibold text-brand-700">({summary.grade})</span>
          </p>
          <p className="text-[11px] text-slate-500">{liveSnapshot.rivalsAnalyzed} rival(s) tracked</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Threat Level</p>
          <p className={cx("mt-1 text-xl font-bold", threatColor(liveSnapshot.threatLevel))}>
            {liveSnapshot.threatLevel}
          </p>
          <p className="text-[11px] text-slate-500">{summary.criticalAlerts} critical open</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Open Rival Alerts</p>
          <p className="mt-1 text-xl font-bold text-amber-600">{summary.openAlerts}</p>
          <p className="text-[11px] text-slate-500">{summary.totalScans} total scan(s)</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Counter-Moves Sent</p>
          <p className="mt-1 text-xl font-bold text-emerald-600">{summary.counteredCount}</p>
          <p className="text-[11px] text-slate-500">{summary.dismissedCount} dismissed</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Top Local Rival</p>
          <p className="mt-1 truncate text-sm font-bold text-slate-900">
            {liveSnapshot.topRival ? liveSnapshot.topRival.name : "None synced yet"}
          </p>
          <p className="text-[11px] text-slate-500">
            {liveSnapshot.topRival
              ? `${liveSnapshot.topRival.rating.toFixed(1)}★ · ${liveSnapshot.topRival.reviewCount} reviews`
              : "Run Competitor Radar first"}
          </p>
        </Card>
      </div>

      {/* Policy Card */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Eye className="size-4 text-brand-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Competitor Watchdog Agent Policy</h3>
              <p className="text-xs text-slate-500">
                Continuously monitors rival ratings, review surges, Maps 3-Pack displacements, and Geo-Grid SoLV erosion.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => saveConfig.mutate()} loading={saveConfig.isPending}>
              <ShieldCheck className="size-3.5" /> Save Policy
            </Button>
            <Button size="sm" onClick={() => runScan.mutate()} loading={runScan.isPending}>
              <Play className="size-3.5" /> Run Watchdog Scan
            </Button>
          </div>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-4">
          <div>
            <label className="text-xs font-medium text-slate-700">Scan Cadence</label>
            <select
              value={cadence}
              onChange={(e) => setCadence(e.target.value as WatchdogCadence)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Review Gap Alert Threshold</label>
            <input
              type="number"
              min={5}
              max={500}
              value={reviewGapThreshold}
              onChange={(e) => setReviewGapThreshold(Math.max(5, Math.min(500, Number(e.target.value) || 20)))}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Rating Gap Alert (★)</label>
            <input
              type="number"
              step={0.1}
              min={0.1}
              max={2}
              value={ratingGapThreshold}
              onChange={(e) => setRatingGapThreshold(Math.max(0.1, Math.min(2, Number(e.target.value) || 0.2)))}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-col justify-center gap-2 rounded-lg bg-slate-50 p-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Watchdog Enabled
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={notifyOnCritical}
                onChange={(e) => setNotifyOnCritical(e.target.checked)}
              />
              Alert owner on CRITICAL
            </label>
          </div>
        </div>
      </Card>

      {/* Rival Threat Alerts Queue */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-rose-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Rival Threat Alerts &amp; 1-Tap Counter-Moves</h3>
              <p className="text-xs text-slate-500">
                Launch counter-moves straight into your Agent Orchestrator Approval Gate.
              </p>
            </div>
          </div>
          <button type="button" onClick={() => void downloadFromApi("/api/agents/watchdog/export")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="size-3.5" /> Export CSV
          </button>
        </div>

        {alerts.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No competitor alerts detected yet. Click &quot;Run Watchdog Scan&quot; above to benchmark against nearby rivals.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {alerts.map((a) => (
              <div key={a.id} className="rounded-xl border border-slate-200 p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", severityBadge(a.severity))}>
                        {a.severity}
                      </span>
                      <span className="text-xs font-semibold text-slate-900">{a.title}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {a.type.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{a.evidence}</p>
                    <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                      <p className="font-semibold text-brand-700">Counter-Move: {a.counterMoveTitle}</p>
                      <p className="mt-0.5 text-slate-700">{a.counterMoveAction}</p>
                    </div>
                  </div>

                  {a.status === "OPEN" ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        loading={counterAlert.isPending}
                        onClick={() => counterAlert.mutate(a.id)}
                      >
                        <Zap className="size-3.5" /> Counter-Move
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={dismissAlert.isPending}
                        onClick={() => dismissAlert.mutate(a.id)}
                      >
                        <XCircle className="size-3.5" /> Dismiss
                      </Button>
                    </div>
                  ) : a.status === "COUNTERED" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="size-3.5" /> Counter-Move Queued
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Dismissed</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
