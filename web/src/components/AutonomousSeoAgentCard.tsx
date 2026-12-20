import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Download,
  Globe2,
  Play,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, Spinner, cx, errorText, useToast } from "./ui";
import { api, post, put, downloadFromApi } from "../lib/api";

type SeoAgentCadence = "DAILY" | "WEEKLY" | "BIWEEKLY";
type SeoAgentFocusArea =
  | "GBP_POSTS"
  | "KEYWORD_RANK_DEFENSE"
  | "CITATIONS_NAP"
  | "MEDIA_FRESHNESS"
  | "REVIEW_VELOCITY";

interface SeoAgentAction {
  id: string;
  focusArea: SeoAgentFocusArea;
  priority: "CRITICAL" | "HIGH" | "MEDIUM";
  toolKey: string;
  title: string;
  rationale: string;
  expectedImpact: string;
  payloadSummary: string;
  status: "OPEN" | "PROPOSED" | "APPLIED" | "DISMISSED";
  createdAt: string;
}

interface SeoAgentRun {
  id: string;
  ranAt: string;
  seoHealthScore: number;
  grade: string;
  findingsCount: number;
  newActionsCount: number;
  autoQueuedCount: number;
}

interface SeoAgentResponse {
  config: {
    enabled: boolean;
    cadence: SeoAgentCadence;
    autoQueueLowRisk: boolean;
    maxRecommendationsPerRun: number;
    targetCity: string;
    focusAreas: SeoAgentFocusArea[];
    lastRunAt: string | null;
  };
  summary: {
    seoHealthScore: number;
    grade: string;
    openRecommendations: number;
    criticalOpen: number;
    proposedOrApplied: number;
    totalRuns: number;
    cadence: SeoAgentCadence;
    autoQueueLowRisk: boolean;
  };
  liveDiagnostics: {
    gbpPostFreshness: string;
    mediaCoverage: string;
    keywordVisibility: string;
    citationConsistency: string;
    reviewTrust: string;
    geoGridSolv: number | null;
  };
  focusAreaCatalog: SeoAgentFocusArea[];
  runs: SeoAgentRun[];
  actions: SeoAgentAction[];
}

const FOCUS_LABELS: Record<SeoAgentFocusArea, string> = {
  GBP_POSTS: "GBP Post Freshness",
  KEYWORD_RANK_DEFENSE: "Keyword & Geo-Grid Defense",
  CITATIONS_NAP: "Citations & NAP Drift",
  MEDIA_FRESHNESS: "Storefront Photo Coverage",
  REVIEW_VELOCITY: "Review Reply & Velocity",
};

function priorityBadge(p: SeoAgentAction["priority"]): string {
  if (p === "CRITICAL") return "bg-rose-100 text-rose-700";
  if (p === "HIGH") return "bg-amber-100 text-amber-800";
  return "bg-sky-100 text-sky-700";
}

function statusBadge(s: SeoAgentAction["status"]): string {
  if (s === "APPLIED" || s === "PROPOSED") return "bg-emerald-100 text-emerald-700";
  if (s === "DISMISSED") return "bg-slate-200 text-slate-600";
  return "bg-amber-100 text-amber-800";
}

export function AutonomousSeoAgentCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["agent-seo"],
    queryFn: () => api<SeoAgentResponse>("/agents/seo"),
  });

  const [enabled, setEnabled] = useState(true);
  const [cadence, setCadence] = useState<SeoAgentCadence>("WEEKLY");
  const [autoQueueLowRisk, setAutoQueueLowRisk] = useState(false);
  const [maxRecommendationsPerRun, setMaxRecommendationsPerRun] = useState(5);
  const [targetCity, setTargetCity] = useState("");
  const [focusAreas, setFocusAreas] = useState<SeoAgentFocusArea[]>([]);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.config.enabled);
    setCadence(data.config.cadence);
    setAutoQueueLowRisk(data.config.autoQueueLowRisk);
    setMaxRecommendationsPerRun(data.config.maxRecommendationsPerRun);
    setTargetCity(data.config.targetCity);
    setFocusAreas(data.config.focusAreas);
  }, [data]);

  const saveConfig = useMutation({
    mutationFn: () =>
      put("/agents/seo/config", {
        enabled,
        cadence,
        autoQueueLowRisk,
        maxRecommendationsPerRun,
        targetCity,
        focusAreas,
      }),
    onSuccess: () => {
      toast("Autonomous Local SEO Agent policy saved.");
      qc.invalidateQueries({ queryKey: ["agent-seo"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runScan = useMutation({
    mutationFn: () =>
      post<{ run: SeoAgentRun }>("/agents/seo/run", {}),
    onSuccess: (res) => {
      toast(
        `SEO scan complete: Score ${res.run.seoHealthScore}/100 (${res.run.grade}) · ${res.run.newActionsCount} new action(s).`,
      );
      qc.invalidateQueries({ queryKey: ["agent-seo"] });
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const proposeAction = useMutation({
    mutationFn: (actionId: string) =>
      post<{ autoApproved: boolean }>(`/agents/seo/actions/${actionId}/propose`, {}),
    onSuccess: (res) => {
      toast(
        res.autoApproved
          ? "SEO action auto-executed within your Orchestrator policy."
          : "SEO action queued in Agent Orchestrator Approval Gate.",
      );
      qc.invalidateQueries({ queryKey: ["agent-seo"] });
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const dismissAction = useMutation({
    mutationFn: (actionId: string) => post(`/agents/seo/actions/${actionId}/dismiss`, {}),
    onSuccess: () => {
      toast("Recommendation dismissed.");
      qc.invalidateQueries({ queryKey: ["agent-seo"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const toggleFocus = (area: SeoAgentFocusArea) => {
    setFocusAreas((prev) =>
      prev.includes(area) ? prev.filter((x) => x !== area) : [...prev, area],
    );
  };

  if (isLoading || !data) {
    return (
      <Card className="flex min-h-[260px] items-center justify-center p-6">
        <Spinner />
      </Card>
    );
  }

  const { summary, liveDiagnostics, actions, runs } = data;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Local SEO Health</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {summary.seoHealthScore}/100 <span className="text-sm text-brand-600">({summary.grade})</span>
          </p>
          <p className="text-[11px] text-slate-500">Live 5-pillar signal score</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Open Actions</p>
          <p className={cx("mt-1 text-xl font-bold", summary.criticalOpen > 0 ? "text-rose-600" : "text-slate-900")}>
            {summary.openRecommendations}
          </p>
          <p className="text-[11px] text-slate-500">{summary.criticalOpen} critical priority</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Proposed / Applied</p>
          <p className="mt-1 text-xl font-bold text-emerald-600">{summary.proposedOrApplied}</p>
          <p className="text-[11px] text-slate-500">Sent through Approval Gate</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Autonomous Runs</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{summary.totalRuns}</p>
          <p className="text-[11px] text-slate-500">Cadence: {summary.cadence}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Geo-Grid SoLV</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {liveDiagnostics.geoGridSolv !== null ? `${Math.round(liveDiagnostics.geoGridSolv)}%` : "—"}
          </p>
          <p className="text-[11px] text-slate-500">
            {summary.autoQueueLowRisk ? "Low-risk auto-queue ON" : "Manual proposal mode"}
          </p>
        </Card>
      </div>

      {/* Policy & Autonomous Trigger */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Globe2 className="size-4 text-brand-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Autonomous Local SEO Agent Policy</h3>
              <p className="text-xs text-slate-500">
                Continuously monitors GBP freshness, keyword rankings, Geo-Grid SoLV, citations, and reviews.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => saveConfig.mutate()} loading={saveConfig.isPending}>
              <ShieldCheck className="size-3.5" /> Save Policy
            </Button>
            <Button size="sm" onClick={() => runScan.mutate()} loading={runScan.isPending}>
              <Play className="size-3.5" /> Run Autonomous Scan
            </Button>
          </div>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-4">
          <div>
            <label className="text-xs font-medium text-slate-700">Scan Cadence</label>
            <select
              value={cadence}
              onChange={(e) => setCadence(e.target.value as SeoAgentCadence)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="BIWEEKLY">Bi-Weekly</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Target City / Locality</label>
            <input
              value={targetCity}
              onChange={(e) => setTargetCity(e.target.value)}
              placeholder="e.g. Indore"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Max Actions / Run (1–10)</label>
            <input
              type="number"
              min={1}
              max={10}
              value={maxRecommendationsPerRun}
              onChange={(e) =>
                setMaxRecommendationsPerRun(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-col justify-center gap-2 rounded-lg bg-slate-50 p-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Agent Enabled
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={autoQueueLowRisk}
                onChange={(e) => setAutoQueueLowRisk(e.target.checked)}
              />
              Auto-queue low-risk audits
            </label>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {data.focusAreaCatalog.map((area) => {
            const active = focusAreas.includes(area);
            return (
              <button
                key={area}
                type="button"
                onClick={() => toggleFocus(area)}
                className={cx(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-brand-500 bg-brand-50 text-brand-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                )}
              >
                {FOCUS_LABELS[area]}
              </button>
            );
          })}
        </div>

        {/* Live Signal Diagnostics Strip */}
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs md:grid-cols-5">
          <div>
            <span className="text-[10px] uppercase text-slate-500">GBP Posts</span>
            <p className="font-semibold text-slate-800">{liveDiagnostics.gbpPostFreshness}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-500">Keywords</span>
            <p className="font-semibold text-slate-800">{liveDiagnostics.keywordVisibility}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-500">Citations NAP</span>
            <p className="font-semibold text-slate-800">{liveDiagnostics.citationConsistency}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-500">GBP Photos</span>
            <p className="font-semibold text-slate-800">{liveDiagnostics.mediaCoverage}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-500">Review Trust</span>
            <p className="font-semibold text-slate-800">{liveDiagnostics.reviewTrust}</p>
          </div>
        </div>
      </Card>

      {/* Action Queue */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Autonomous SEO Action Queue</h3>
            <p className="text-xs text-slate-500">
              Send any recommendation directly to the Agent Orchestrator Approval Gate in 1 tap.
            </p>
          </div>
          <button type="button" onClick={() => void downloadFromApi("/api/agents/seo/export")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="size-3.5" /> Export CSV
          </button>
        </div>

        {actions.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No SEO agent recommendations queued yet. Click &quot;Run Autonomous Scan&quot; above to inspect live signals.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {actions.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900">{a.title}</span>
                    <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", priorityBadge(a.priority))}>
                      {a.priority}
                    </span>
                    <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", statusBadge(a.status))}>
                      {a.status}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                      {FOCUS_LABELS[a.focusArea]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{a.rationale}</p>
                  <p className="mt-1 text-[11px] text-emerald-700">Expected Impact: {a.expectedImpact}</p>
                </div>

                {a.status === "OPEN" && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      loading={proposeAction.isPending}
                      onClick={() => proposeAction.mutate(a.id)}
                    >
                      <Zap className="size-3.5" /> Propose via Gate
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={dismissAction.isPending}
                      onClick={() => dismissAction.mutate(a.id)}
                    >
                      <XCircle className="size-3.5" /> Dismiss
                    </Button>
                  </div>
                )}
                {a.status === "PROPOSED" && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="size-3.5" /> Queued in Gate
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {runs.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Recent Autonomous Runs</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {runs.slice(0, 6).map((r) => (
                <div key={r.id} className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-[11px]">
                  <span className="font-semibold text-slate-800">
                    {r.seoHealthScore}/100 ({r.grade})
                  </span>{" "}
                  · {r.findingsCount} findings · {r.newActionsCount} new · {new Date(r.ranAt).toLocaleDateString()}
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
