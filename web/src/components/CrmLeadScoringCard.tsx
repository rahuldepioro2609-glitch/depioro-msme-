import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Brain,
  Check,
  Copy,
  Download,
  ExternalLink,
  Flame,
  MessageCircle,
  Phone,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, post, put, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, errorText, useToast } from "./ui";

interface ScoringConfig {
  enabled: boolean;
  hotThreshold: number;
  warmThreshold: number;
  highValuePaise: number;
  staleDaysThreshold: number;
  defaultLanguage: "ENGLISH" | "HINGLISH" | "HINDI";
  weights: {
    profile: number;
    dealValue: number;
    sourceIntent: number;
    engagement: number;
    recency: number;
    customerHistory: number;
  };
}

interface EvaluatedLead {
  leadId: string;
  name: string;
  phone: string | null;
  company: string | null;
  source: string;
  status: string;
  stageName: string;
  estimatedValuePaise: number;
  previousScore: number;
  score: number;
  scoreDelta: number;
  temperature: "HOT" | "WARM" | "COLD";
  isStale: boolean;
  isOverdue: boolean;
  daysSinceContact: number;
  factors: Array<{
    key: string;
    label: string;
    points: number;
    maxPoints: number;
    detail: string;
  }>;
  nextBestAction: {
    actionType: string;
    priority: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
    channel: string;
    title: string;
    reason: string;
    dueLabel: string;
    suggestedScript: string;
    waLink: string | null;
  };
}

interface ScoringResponse {
  config: ScoringConfig;
  summary: {
    totalEvaluated: number;
    openCount: number;
    hotCount: number;
    warmCount: number;
    coldCount: number;
    avgScore: number;
    criticalActions: number;
    highActions: number;
    staleDeals: number;
    overdueDeals: number;
    driftedScores: number;
  };
  leads: EvaluatedLead[];
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function CrmLeadScoringCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canWrite = can("workspace.operations.write");

  const { data, isLoading } = useQuery({
    queryKey: ["crm-scoring"],
    queryFn: () => api<ScoringResponse>("/crm/scoring"),
  });

  const [draft, setDraft] = useState<ScoringConfig | null>(null);
  const [priorityFilter, setPriorityFilter] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (data?.config && !draft) setDraft(data.config);
  }, [data?.config, draft]);

  const activeCfg = draft ?? data?.config;

  const saveConfig = useMutation({
    mutationFn: () => put<{ config: ScoringConfig }>("/crm/scoring/config", activeCfg),
    onSuccess: (res) => {
      setDraft(res.config);
      qc.invalidateQueries({ queryKey: ["crm-scoring"] });
      toast(tr("Scoring rules saved"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const rescoreAll = useMutation({
    mutationFn: () => post<{ updatedCount: number }>("/crm/scoring/rescore", {}),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["crm-scoring"] });
      qc.invalidateQueries({ queryKey: ["crm-board"] });
      qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
      toast(tr("Rescored {n} deals across pipeline", { n: res.updatedCount }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExportCsv = async () => {
    try {
      const res = await apiFetch("/api/crm/scoring/export", { credentials: "include" });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-crm-ai-lead-scoring.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const copyScript = async (leadId: string, script: string) => {
    try {
      await navigator.clipboard.writeText(script);
      setCopiedId(leadId);
      setTimeout(() => setCopiedId(null), 1600);
      toast(tr("Outreach script copied"));
    } catch {
      toast(tr("Copy failed"), "error");
    }
  };

  if (isLoading || !data || !activeCfg) {
    return <Card className="p-6 text-center text-sm text-slate-500">{tr("Loading AI Lead Scoring & Next-Best-Action...")}</Card>;
  }

  const visibleLeads = data.leads.filter((l) => !priorityFilter || l.nextBestAction.priority === priorityFilter);

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Avg AI Score")}</span>
            <Brain className="size-4 text-brand-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{data.summary.avgScore}/100</p>
          <p className="mt-0.5 text-xs text-slate-500">{data.summary.openCount} {tr("open deals scored")}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Hot / Warm / Cold")}</span>
            <Flame className="size-4 text-rose-500" />
          </div>
          <p className="mt-1 text-xl font-bold text-slate-900">
            <span className="text-rose-600">{data.summary.hotCount}</span> /{" "}
            <span className="text-amber-600">{data.summary.warmCount}</span> /{" "}
            <span className="text-slate-500">{data.summary.coldCount}</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">{tr("Temperature mix")}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Critical Actions")}</span>
            <AlertTriangle className="size-4 text-rose-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-rose-600">{data.summary.criticalActions}</p>
          <p className="mt-0.5 text-xs text-slate-500">{data.summary.highActions} {tr("high priority")}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Overdue / Stale")}</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {data.summary.overdueDeals} / {data.summary.staleDeals}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">{tr("Needs follow-up SLA")}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Score Sync")}</p>
          <p className="mt-1 text-2xl font-bold text-indigo-700">{data.summary.driftedScores}</p>
          <p className="mt-0.5 text-xs text-slate-500">{tr("deals ready to sync")}</p>
        </Card>
      </div>

      {/* Policy Config */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <SlidersHorizontal className="size-4 text-brand-600" /> {tr("Scoring Thresholds & Outreach Language")}
            </h3>
            <p className="text-xs text-slate-500">
              {tr("Configure 6-factor scoring thresholds and generate ready-to-send English, Hinglish, or Hindi outreach scripts.")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="size-3.5" /> {tr("Export CSV")}
            </Button>
            {canWrite && (
              <>
                <Button variant="secondary" size="sm" loading={rescoreAll.isPending} onClick={() => rescoreAll.mutate()}>
                  <RefreshCw className="size-3.5" /> {tr("Rescore All Deals")}
                </Button>
                <Button size="sm" loading={saveConfig.isPending} onClick={() => saveConfig.mutate()}>
                  {tr("Save Scoring Policy")}
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label={tr("HOT Threshold")}>
            <Input
              type="number"
              min="45"
              max="95"
              disabled={!canWrite}
              value={activeCfg.hotThreshold}
              onChange={(e) => setDraft({ ...activeCfg, hotThreshold: Number(e.target.value) || 70 })}
            />
          </Field>
          <Field label={tr("WARM Threshold")}>
            <Input
              type="number"
              min="15"
              max="75"
              disabled={!canWrite}
              value={activeCfg.warmThreshold}
              onChange={(e) => setDraft({ ...activeCfg, warmThreshold: Number(e.target.value) || 40 })}
            />
          </Field>
          <Field label={tr("High-Value Target (₹)")}>
            <Input
              type="number"
              min="1000"
              disabled={!canWrite}
              value={Math.round(activeCfg.highValuePaise / 100)}
              onChange={(e) =>
                setDraft({ ...activeCfg, highValuePaise: Math.max(100_000, (Number(e.target.value) || 25000) * 100) })
              }
            />
          </Field>
          <Field label={tr("Stale Days SLA")}>
            <Input
              type="number"
              min="1"
              max="30"
              disabled={!canWrite}
              value={activeCfg.staleDaysThreshold}
              onChange={(e) => setDraft({ ...activeCfg, staleDaysThreshold: Number(e.target.value) || 3 })}
            />
          </Field>
          <Field label={tr("Script Language")}>
            <Select
              disabled={!canWrite}
              value={activeCfg.defaultLanguage}
              onChange={(e) =>
                setDraft({ ...activeCfg, defaultLanguage: e.target.value as ScoringConfig["defaultLanguage"] })
              }
            >
              <option value="HINGLISH">Hinglish</option>
              <option value="ENGLISH">English</option>
              <option value="HINDI">Hindi (हिंदी)</option>
            </Select>
          </Field>
        </div>
      </Card>

      {/* Next-Best-Action Queue */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Sparkles className="size-4 text-amber-500" /> {tr("Prioritized Next-Best-Action Queue")}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {["", "CRITICAL", "HIGH", "MEDIUM", "LOW"].map((p) => (
              <button
                key={p || "ALL"}
                type="button"
                onClick={() => setPriorityFilter(p)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  priorityFilter === p ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {p || tr("All Priorities")}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 space-y-2.5">
          {visibleLeads.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">{tr("No deals match this priority filter.")}</p>
          ) : (
            visibleLeads.map((lead) => {
              const isExpanded = expandedId === lead.leadId;
              return (
                <div key={lead.leadId} className="rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-brand-300">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{lead.name}</span>
                        <Badge
                          color={lead.temperature === "HOT" ? "red" : lead.temperature === "WARM" ? "amber" : "slate"}
                        >
                          {lead.temperature} · {lead.score}/100
                        </Badge>
                        <Badge
                          color={
                            lead.nextBestAction.priority === "CRITICAL"
                              ? "red"
                              : lead.nextBestAction.priority === "HIGH"
                              ? "amber"
                              : "slate"
                          }
                        >
                          {lead.nextBestAction.priority}
                        </Badge>
                        {lead.scoreDelta !== 0 && (
                          <span className={`text-[11px] font-semibold ${lead.scoreDelta > 0 ? "text-emerald-600" : "text-rose-600"}`}>
                            {lead.scoreDelta > 0 ? `+${lead.scoreDelta}` : lead.scoreDelta}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {lead.stageName} · {formatInr(lead.estimatedValuePaise)} · {lead.source} · {lead.daysSinceContact}d ago
                      </p>
                      <p className="mt-1.5 text-xs font-semibold text-indigo-800">
                        → {lead.nextBestAction.title} ({lead.nextBestAction.dueLabel})
                      </p>
                      <p className="text-[11px] text-slate-600">{lead.nextBestAction.reason}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {lead.nextBestAction.waLink && (
                        <a
                          href={lead.nextBestAction.waLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="size-3.5" /> WhatsApp <ExternalLink className="size-3" />
                        </a>
                      )}
                      {lead.phone && (
                        <a
                          href={`tel:${lead.phone}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Phone className="size-3.5" /> {tr("Call")}
                        </a>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => copyScript(lead.leadId, lead.nextBestAction.suggestedScript)}
                      >
                        {copiedId === lead.leadId ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                        {tr("Script")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setExpandedId(isExpanded ? null : lead.leadId)}
                      >
                        {isExpanded ? tr("Hide Why") : tr("Why?")}
                      </Button>
                    </div>
                  </div>

                  {/* Suggested Script Preview */}
                  <div className="mt-2.5 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    {lead.nextBestAction.suggestedScript}
                  </div>

                  {/* Explainable 6-Factor Score Breakdown */}
                  {isExpanded && (
                    <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-3">
                      {lead.factors.map((f) => {
                        const pct = f.maxPoints > 0 ? Math.round((f.points / f.maxPoints) * 100) : 0;
                        return (
                          <div key={f.key} className="rounded-lg border border-slate-100 bg-white p-2.5 text-xs">
                            <div className="flex items-center justify-between font-semibold text-slate-800">
                              <span>{f.label}</span>
                              <span>
                                {f.points}/{f.maxPoints}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
                            </div>
                            <p className="mt-1 text-[11px] text-slate-500">{f.detail}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}
