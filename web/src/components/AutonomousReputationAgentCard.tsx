import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Play,
  ShieldCheck,
  Star,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, Spinner, cx, errorText, useToast } from "./ui";
import { api, post, put, downloadFromApi } from "../lib/api";

type ReputationTone = "WARM_LOCAL" | "PROFESSIONAL" | "EMPATHETIC_RECOVERY";
type ReputationLanguage = "HINGLISH" | "ENGLISH" | "HINDI";

interface ReputationAgentItem {
  id: string;
  kind: "NEGATIVE_REVIEW_SLA" | "POSITIVE_REVIEW_DRAFT" | "PRIVATE_FUNNEL_RECOVERY";
  priority: "CRITICAL" | "HIGH" | "MEDIUM";
  reviewId?: string;
  author: string;
  rating: number;
  reviewSnippet: string;
  draftReply: string;
  rationale: string;
  slaBreached: boolean;
  status: "OPEN" | "PROPOSED" | "APPLIED" | "DISMISSED";
  createdAt: string;
}

interface ReputationAgentRun {
  id: string;
  ranAt: string;
  healthScore: number;
  grade: string;
  newItemsCount: number;
  criticalSlaCount: number;
  autoQueuedCount: number;
}

interface ReputationAgentResponse {
  config: {
    enabled: boolean;
    autoDraftPositiveMinStars: number;
    escalateMaxStars: number;
    slaHours: number;
    tone: ReputationTone;
    language: ReputationLanguage;
    autoQueueDraftsToGate: boolean;
    lastRunAt: string | null;
  };
  summary: {
    healthScore: number;
    grade: string;
    pendingItems: number;
    criticalSlaBreaches: number;
    appliedOrProposed: number;
    totalRuns: number;
    slaHours: number;
  };
  liveMetrics: {
    avgRating: number;
    replyRatePct: number;
    unrepliedCount: number;
    slaBreachedCount: number;
  };
  runs: ReputationAgentRun[];
  items: ReputationAgentItem[];
}

function priorityBadge(p: ReputationAgentItem["priority"]): string {
  if (p === "CRITICAL") return "bg-rose-100 text-rose-700";
  if (p === "HIGH") return "bg-amber-100 text-amber-800";
  return "bg-emerald-100 text-emerald-700";
}

function statusBadge(s: ReputationAgentItem["status"]): string {
  if (s === "APPLIED" || s === "PROPOSED") return "bg-emerald-100 text-emerald-700";
  if (s === "DISMISSED") return "bg-slate-200 text-slate-600";
  return "bg-amber-100 text-amber-800";
}

export function AutonomousReputationAgentCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["agent-reputation"],
    queryFn: () => api<ReputationAgentResponse>("/agents/reputation"),
  });

  const [enabled, setEnabled] = useState(true);
  const [tone, setTone] = useState<ReputationTone>("WARM_LOCAL");
  const [language, setLanguage] = useState<ReputationLanguage>("HINGLISH");
  const [slaHours, setSlaHours] = useState(12);
  const [escalateMaxStars, setEscalateMaxStars] = useState(3);
  const [autoQueueDraftsToGate, setAutoQueueDraftsToGate] = useState(false);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.config.enabled);
    setTone(data.config.tone);
    setLanguage(data.config.language);
    setSlaHours(data.config.slaHours);
    setEscalateMaxStars(data.config.escalateMaxStars);
    setAutoQueueDraftsToGate(data.config.autoQueueDraftsToGate);
  }, [data]);

  const saveConfig = useMutation({
    mutationFn: () =>
      put("/agents/reputation/config", {
        enabled,
        tone,
        language,
        slaHours,
        escalateMaxStars,
        autoQueueDraftsToGate,
      }),
    onSuccess: () => {
      toast("Autonomous Reputation Agent policy saved.");
      qc.invalidateQueries({ queryKey: ["agent-reputation"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runScan = useMutation({
    mutationFn: () => post<{ run: ReputationAgentRun }>("/agents/reputation/run", {}),
    onSuccess: (res) => {
      toast(
        `Reputation scan complete: Score ${res.run.healthScore}/100 (${res.run.grade}) · ${res.run.newItemsCount} new item(s).`,
      );
      qc.invalidateQueries({ queryKey: ["agent-reputation"] });
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const applyItem = useMutation({
    mutationFn: (itemId: string) =>
      post<{ appliedToReview: boolean; autoApproved: boolean }>(`/agents/reputation/items/${itemId}/apply`, {}),
    onSuccess: (res) => {
      toast(
        res.appliedToReview
          ? "Draft reply saved to Google Review & logged in Agent Orchestrator."
          : "Recovery action queued in Agent Orchestrator Approval Gate.",
      );
      qc.invalidateQueries({ queryKey: ["agent-reputation"] });
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const dismissItem = useMutation({
    mutationFn: (itemId: string) => post(`/agents/reputation/items/${itemId}/dismiss`, {}),
    onSuccess: () => {
      toast("Reputation item dismissed.");
      qc.invalidateQueries({ queryKey: ["agent-reputation"] });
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

  const { summary, liveMetrics, items, runs } = data;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Reputation Health</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {summary.healthScore}/100 <span className="text-sm text-brand-600">({summary.grade})</span>
          </p>
          <p className="text-[11px] text-slate-500">
            Avg {liveMetrics.avgRating > 0 ? `${liveMetrics.avgRating}★` : "—"} · {liveMetrics.replyRatePct}% replied
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Pending Drafts</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{summary.pendingItems}</p>
          <p className="text-[11px] text-slate-500">{liveMetrics.unrepliedCount} unreplied reviews</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Critical / SLA</p>
          <p
            className={cx(
              "mt-1 text-xl font-bold",
              summary.criticalSlaBreaches > 0 ? "text-rose-600" : "text-emerald-600",
            )}
          >
            {summary.criticalSlaBreaches}
          </p>
          <p className="text-[11px] text-slate-500">Target SLA: {summary.slaHours}h</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Applied / Queued</p>
          <p className="mt-1 text-xl font-bold text-emerald-600">{summary.appliedOrProposed}</p>
          <p className="text-[11px] text-slate-500">Handled by Reputation Agent</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Autonomous Runs</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{summary.totalRuns}</p>
          <p className="text-[11px] text-slate-500">
            {data.config.enabled ? "Agent Active" : "Paused"}
          </p>
        </Card>
      </div>

      {/* Policy Card */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Star className="size-4 text-amber-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Autonomous Reputation Agent Policy</h3>
              <p className="text-xs text-slate-500">
                Auto-drafts brand-aligned review replies, tracks low-rating recovery SLAs, and catches private funnel feedback.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => saveConfig.mutate()} loading={saveConfig.isPending}>
              <ShieldCheck className="size-3.5" /> Save Policy
            </Button>
            <Button size="sm" onClick={() => runScan.mutate()} loading={runScan.isPending}>
              <Play className="size-3.5" /> Run Reputation Scan
            </Button>
          </div>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-5">
          <div>
            <label className="text-xs font-medium text-slate-700">Reply Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as ReputationLanguage)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="HINGLISH">Hinglish</option>
              <option value="ENGLISH">English</option>
              <option value="HINDI">Hindi</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Brand Reply Tone</label>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value as ReputationTone)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="WARM_LOCAL">Warm Local</option>
              <option value="PROFESSIONAL">Professional</option>
              <option value="EMPATHETIC_RECOVERY">Empathetic Recovery</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Recovery SLA (hours)</label>
            <input
              type="number"
              min={2}
              max={72}
              value={slaHours}
              onChange={(e) => setSlaHours(Math.max(2, Math.min(72, Number(e.target.value) || 12)))}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Escalate Ratings ≤</label>
            <select
              value={escalateMaxStars}
              onChange={(e) => setEscalateMaxStars(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value={1}>1★ only</option>
              <option value={2}>1★ – 2★</option>
              <option value={3}>1★ – 3★</option>
            </select>
          </div>

          <div className="flex flex-col justify-center gap-2 rounded-lg bg-slate-50 p-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Agent Enabled
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={autoQueueDraftsToGate}
                onChange={(e) => setAutoQueueDraftsToGate(e.target.checked)}
              />
              Auto-queue to Gate
            </label>
          </div>
        </div>
      </Card>

      {/* Queue Card */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Autonomous Reply &amp; Recovery Queue</h3>
            <p className="text-xs text-slate-500">
              Review AI-drafted responses and apply them to Google Reviews or route recovery actions through the Approval Gate.
            </p>
          </div>
          <button type="button" onClick={() => void downloadFromApi("/api/agents/reputation/export")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="size-3.5" /> Export CSV
          </button>
        </div>

        {items.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No pending review replies or escalations. Click &quot;Run Reputation Scan&quot; above to inspect live reviews.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {items.map((item) => (
              <div key={item.id} className="rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-900">
                        {item.author} · {item.rating}★
                      </span>
                      <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", priorityBadge(item.priority))}>
                        {item.priority}
                      </span>
                      <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", statusBadge(item.status))}>
                        {item.status}
                      </span>
                      {item.slaBreached && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          <AlertTriangle className="size-2.5" /> SLA BREACH
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-600">&ldquo;{item.reviewSnippet}&rdquo;</p>
                    <p className="mt-1 text-[11px] text-slate-500">{item.rationale}</p>
                    <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-800">
                      <span className="font-semibold text-brand-700">Draft Reply: </span>
                      {item.draftReply}
                    </div>
                  </div>

                  {item.status === "OPEN" ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        loading={applyItem.isPending}
                        onClick={() => applyItem.mutate(item.id)}
                      >
                        <Zap className="size-3.5" /> {item.reviewId ? "Apply Draft" : "Send to Gate"}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={dismissItem.isPending}
                        onClick={() => dismissItem.mutate(item.id)}
                      >
                        <XCircle className="size-3.5" /> Dismiss
                      </Button>
                    </div>
                  ) : item.status === "APPLIED" || item.status === "PROPOSED" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="size-3.5" /> {item.status}
                    </span>
                  ) : null}
                </div>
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
                    {r.healthScore}/100 ({r.grade})
                  </span>{" "}
                  · {r.newItemsCount} new · {r.criticalSlaCount} SLA critical · {new Date(r.ranAt).toLocaleDateString()}
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
