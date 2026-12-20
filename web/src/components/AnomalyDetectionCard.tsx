import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, Spinner, cx, errorText, useToast } from "./ui";
import { api, post, put, downloadFromApi } from "../lib/api";

interface AnomalyAlert {
  id: string;
  category: "TRAFFIC_REVENUE" | "REVIEW_SENTIMENT" | "CREDIT_BURN" | "MESSAGE_FAILURE" | "LEAD_DROP";
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  title: string;
  evidence: string;
  observedValue: string;
  baselineValue: string;
  recommendedAction: string;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
  createdAt: string;
}

interface AnomalyResponse {
  config: {
    enabled: boolean;
    sensitivity: "STRICT" | "BALANCED" | "RELAXED";
    creditBurnSpikeMultiplier: number;
    lowCreditWarningThreshold: number;
    notifyOnCritical: boolean;
    lastScanAt: string | null;
  };
  summary: {
    stabilityScore: number;
    grade: string;
    openAlerts: number;
    criticalOpen: number;
    acknowledged: number;
    resolved: number;
    totalScans: number;
  };
  liveDiagnostics: {
    revenueDeltaPct: number | null;
    leadsDeltaPct: number | null;
    creditBurnRatio: number | null;
    lowStarReviewsLast7d: number;
    messageFailureRatePct: number;
    aiCreditsBalance: number;
    creditRunwayDays: number | null;
  };
  alerts: AnomalyAlert[];
}

export function AnomalyDetectionCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["agent-anomalies"],
    queryFn: () => api<AnomalyResponse>("/agents/anomalies"),
  });

  const [enabled, setEnabled] = useState(true);
  const [sensitivity, setSensitivity] = useState<"STRICT" | "BALANCED" | "RELAXED">("BALANCED");
  const [creditBurnSpikeMultiplier, setCreditBurnSpikeMultiplier] = useState(2.0);
  const [lowCreditWarningThreshold, setLowCreditWarningThreshold] = useState(20);
  const [notifyOnCritical, setNotifyOnCritical] = useState(true);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.config.enabled);
    setSensitivity(data.config.sensitivity);
    setCreditBurnSpikeMultiplier(data.config.creditBurnSpikeMultiplier);
    setLowCreditWarningThreshold(data.config.lowCreditWarningThreshold);
    setNotifyOnCritical(data.config.notifyOnCritical);
  }, [data]);

  const saveConfig = useMutation({
    mutationFn: () =>
      put("/agents/anomalies/config", {
        enabled,
        sensitivity,
        creditBurnSpikeMultiplier,
        lowCreditWarningThreshold,
        notifyOnCritical,
      }),
    onSuccess: () => {
      toast("Anomaly detection thresholds saved.");
      qc.invalidateQueries({ queryKey: ["agent-anomalies"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runScan = useMutation({
    mutationFn: () => post<{ run: { newAlertsCount: number; stabilityScore: number } }>("/agents/anomalies/scan", {}),
    onSuccess: (res) => {
      toast(
        `Anomaly scan complete: Stability ${res.run.stabilityScore}/100, ${res.run.newAlertsCount} new alert(s).`,
      );
      qc.invalidateQueries({ queryKey: ["agent-anomalies"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const updateAlertStatus = useMutation({
    mutationFn: (vars: { alertId: string; status: "ACKNOWLEDGED" | "RESOLVED" }) =>
      post(`/agents/anomalies/alerts/${vars.alertId}/status`, { status: vars.status }),
    onSuccess: () => {
      toast("Alert status updated.");
      qc.invalidateQueries({ queryKey: ["agent-anomalies"] });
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

  const { summary, liveDiagnostics } = data;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">System Stability Score</span>
            <Activity className="size-4 text-brand-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {summary.stabilityScore}/100{" "}
            <span className="text-sm font-semibold text-brand-600">({summary.grade})</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{summary.totalScans} scan(s) recorded</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Open Anomalies</span>
            <AlertTriangle className="size-4 text-amber-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary.openAlerts}</p>
          <p className="mt-1 text-[11px] text-rose-600">{summary.criticalOpen} critical</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">AI Credit Runway</span>
            <ShieldAlert className="size-4 text-indigo-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {liveDiagnostics.creditRunwayDays !== null ? `${liveDiagnostics.creditRunwayDays}d` : "Stable"}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{liveDiagnostics.aiCreditsBalance} credits left</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Message Failure (7d)</span>
            <ShieldCheck className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{liveDiagnostics.messageFailureRatePct}%</p>
          <p className="mt-1 text-[11px] text-slate-500">
            {liveDiagnostics.lowStarReviewsLast7d} low-star review(s) in 7d
          </p>
        </Card>
      </div>

      {/* Policy & Controls */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Anomaly Detection Engine (Traffic, Review &amp; Credit Burn Alerts)
            </h3>
            <p className="text-xs text-slate-500">
              Monitors 7-day signals against 3-week baselines to catch drops and burn spikes early.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void downloadFromApi("/api/agents/anomalies/export")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Download className="size-3.5" /> CSV
            </button>
            <Button size="sm" variant="secondary" onClick={() => saveConfig.mutate()} loading={saveConfig.isPending}>
              Save Policy
            </Button>
            <Button size="sm" onClick={() => runScan.mutate()} loading={runScan.isPending}>
              <RefreshCw className="size-3.5" /> Run Anomaly Scan
            </Button>
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="text-xs font-medium text-slate-700">Sensitivity</label>
            <select
              value={sensitivity}
              onChange={(e) => setSensitivity(e.target.value as "STRICT" | "BALANCED" | "RELAXED")}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="STRICT">Strict (25% drop / 12% fail)</option>
              <option value="BALANCED">Balanced (40% drop / 20% fail)</option>
              <option value="RELAXED">Relaxed (55% drop / 30% fail)</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Credit Burn Spike (× baseline)</label>
            <input
              type="number"
              step={0.1}
              min={1.3}
              max={5}
              value={creditBurnSpikeMultiplier}
              onChange={(e) => setCreditBurnSpikeMultiplier(Number(e.target.value) || 2.0)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Low Credit Warning</label>
            <input
              type="number"
              min={5}
              max={500}
              value={lowCreditWarningThreshold}
              onChange={(e) => setLowCreditWarningThreshold(Number(e.target.value) || 20)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-col justify-center gap-1.5 pt-2 text-xs">
            <label className="flex items-center gap-2 font-medium text-slate-700">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Detector Active
            </label>
            <label className="flex items-center gap-2 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={notifyOnCritical}
                onChange={(e) => setNotifyOnCritical(e.target.checked)}
              />
              Notify Owner on Critical
            </label>
          </div>
        </div>
      </Card>

      {/* Alerts Queue */}
      <Card className="p-4">
        <h4 className="text-sm font-semibold text-slate-900">Detected Anomalies ({data.alerts.length})</h4>
        {data.alerts.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No anomalies recorded yet. Click &quot;Run Anomaly Scan&quot; to evaluate live workspace baselines.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {data.alerts.slice(0, 20).map((a) => (
              <div
                key={a.id}
                className={cx(
                  "rounded-xl border p-3 text-xs",
                  a.status === "RESOLVED"
                    ? "border-slate-200 bg-slate-50/60 opacity-75"
                    : a.severity === "CRITICAL"
                      ? "border-rose-200 bg-rose-50/40"
                      : "border-amber-200 bg-amber-50/30",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cx(
                          "rounded px-1.5 py-0.5 text-[10px] font-bold",
                          a.severity === "CRITICAL"
                            ? "bg-rose-600 text-white"
                            : a.severity === "HIGH"
                              ? "bg-amber-600 text-white"
                              : "bg-slate-600 text-white",
                        )}
                      >
                        {a.severity}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {a.category}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {a.status}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-slate-900">{a.title}</p>
                    <p className="mt-0.5 text-slate-600">{a.evidence}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Observed: <strong>{a.observedValue}</strong> · Baseline: <strong>{a.baselineValue}</strong>
                    </p>
                    <p className="mt-1 text-[11px] text-brand-700">Action: {a.recommendedAction}</p>
                  </div>
                  {a.status !== "RESOLVED" && (
                    <div className="flex shrink-0 gap-1.5">
                      {a.status === "OPEN" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => updateAlertStatus.mutate({ alertId: a.id, status: "ACKNOWLEDGED" })}
                          loading={updateAlertStatus.isPending}
                        >
                          Acknowledge
                        </Button>
                      )}
                      <Button
                        size="sm"
                        onClick={() => updateAlertStatus.mutate({ alertId: a.id, status: "RESOLVED" })}
                        loading={updateAlertStatus.isPending}
                      >
                        <CheckCircle2 className="size-3.5" /> Resolve
                      </Button>
                    </div>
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
