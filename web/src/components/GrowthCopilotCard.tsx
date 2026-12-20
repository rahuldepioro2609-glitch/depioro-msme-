import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Bot,
  Database,
  Download,
  Send,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card, Spinner, cx, errorText, useToast } from "./ui";
import { api, del, post, downloadFromApi } from "../lib/api";

type CopilotLanguage = "HINGLISH" | "ENGLISH";

interface CopilotCitation {
  source: "METRICS" | "REVIEWS" | "LEADS" | "SEO" | "MEMORY";
  label: string;
  value: string;
  detail: string;
}

interface CopilotRecommendedAction {
  toolKey: string;
  title: string;
  rationale: string;
  payloadSummary: string;
  route: string;
}

interface CopilotTurn {
  id: string;
  question: string;
  language: CopilotLanguage;
  intent: string;
  answer: string;
  citations: CopilotCitation[];
  recommendedActions: CopilotRecommendedAction[];
  followUps: string[];
  createdAt: string;
}

interface CopilotContextResponse {
  context: {
    businessName: string;
    revenue30dPaise: number;
    revenueDeltaPct: number;
    khataDuePaise: number;
    totalReviews: number;
    avgRating: number;
    unrepliedReviewsCount: number;
    urgentLowRatingCount: number;
    openLeadsCount: number;
    hotLeadsCount: number;
    overdueFollowUpsCount: number;
    openPipelinePaise: number;
    trackedKeywordsCount: number;
    top3KeywordsCount: number;
    memoryCount: number;
    pendingApprovalsCount: number;
  };
  prompts: Array<{ label: string; question: string; intent: string }>;
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function GrowthCopilotCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();

  const [language, setLanguage] = useState<CopilotLanguage>("HINGLISH");
  const [question, setQuestion] = useState("");

  const { data: ctxData, isLoading: loadingCtx } = useQuery({
    queryKey: ["agent-copilot-context"],
    queryFn: () => api<CopilotContextResponse>("/agents/copilot/context"),
  });

  const { data: historyData, isLoading: loadingHist } = useQuery({
    queryKey: ["agent-copilot-history"],
    queryFn: () => api<{ turns: CopilotTurn[] }>("/agents/copilot/history"),
  });

  const ask = useMutation({
    mutationFn: (q: string) =>
      post<{ turn: CopilotTurn }>("/agents/copilot/ask", {
        question: q,
        language,
      }),
    onSuccess: () => {
      setQuestion("");
      qc.invalidateQueries({ queryKey: ["agent-copilot-history"] });
      qc.invalidateQueries({ queryKey: ["agent-copilot-context"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const clearHistory = useMutation({
    mutationFn: () => del("/agents/copilot/history"),
    onSuccess: () => {
      toast("Copilot history cleared.");
      qc.invalidateQueries({ queryKey: ["agent-copilot-history"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const proposeAction = useMutation({
    mutationFn: (action: CopilotRecommendedAction) =>
      post<{ proposal: { autoApproved: boolean } }>("/agents/orchestrator/propose", {
        agentName: "DEPIORO Growth Copilot",
        toolKey: action.toolKey,
        title: action.title,
        rationale: action.rationale,
        payloadSummary: action.payloadSummary,
      }),
    onSuccess: (res) => {
      toast(
        res.proposal.autoApproved
          ? "Action auto-executed within your Agent Orchestrator policy."
          : "Action sent to Agent Orchestrator Approval Gate for 1-tap review.",
      );
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
      qc.invalidateQueries({ queryKey: ["agent-copilot-context"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const submitQuestion = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || ask.isPending) return;
    ask.mutate(trimmed);
  };

  if (loadingCtx || loadingHist || !ctxData) {
    return (
      <Card className="flex min-h-[300px] items-center justify-center p-6">
        <Spinner />
      </Card>
    );
  }

  const c = ctxData.context;
  const turns = historyData?.turns ?? [];

  return (
    <div className="space-y-4">
      {/* Live Data Grounding Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">30d Revenue</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatInr(c.revenue30dPaise)}</p>
          <p className={cx("text-[11px]", c.revenueDeltaPct >= 0 ? "text-emerald-600" : "text-rose-600")}>
            {c.revenueDeltaPct >= 0 ? `+${c.revenueDeltaPct}%` : `${c.revenueDeltaPct}%`} · Due {formatInr(c.khataDuePaise)}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Google Reviews</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {c.totalReviews > 0 ? `${c.avgRating}★` : "—"} <span className="text-xs font-normal text-slate-500">({c.totalReviews})</span>
          </p>
          <p className="text-[11px] text-slate-500">
            {c.unrepliedReviewsCount} unreplied · {c.urgentLowRatingCount} urgent
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">CRM Pipeline</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatInr(c.openPipelinePaise)}</p>
          <p className="text-[11px] text-slate-500">
            {c.openLeadsCount} open · {c.hotLeadsCount} hot · {c.overdueFollowUpsCount} overdue
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">SEO &amp; Agent Gates</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {c.top3KeywordsCount}/{c.trackedKeywordsCount} <span className="text-xs font-normal text-slate-500">Top-3</span>
          </p>
          <p className="text-[11px] text-slate-500">
            {c.memoryCount} memories · {c.pendingApprovalsCount} pending approvals
          </p>
        </Card>
      </div>

      {/* Main Copilot Chat Card */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-full bg-brand-gradient text-white">
              <Sparkles className="size-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">DEPIORO Growth Copilot</h3>
              <p className="text-[11px] text-slate-500">
                Grounded live across Revenue, Khata, Google Reviews, CRM Pipeline, SEO &amp; Agent Memory
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {(["HINGLISH", "ENGLISH"] as CopilotLanguage[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={cx(
                    "rounded-md px-2.5 py-1 font-medium transition-colors",
                    language === lang ? "bg-brand-600 text-white" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  {lang === "HINGLISH" ? "Hinglish" : "English"}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => void downloadFromApi("/api/agents/copilot/export")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Download className="size-3.5" /> CSV
            </button>
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => confirm("Clear Growth Copilot history?") && clearHistory.mutate()}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                title="Clear history"
              >
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        </div>

        {/* Quick Briefing Prompts */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {ctxData.prompts.map((p) => (
            <button
              key={p.label}
              type="button"
              disabled={ask.isPending}
              onClick={() => submitQuestion(p.question)}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-50"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(question);
          }}
          className="mt-3 flex gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={500}
            placeholder="Ask about revenue, khata dues, unreplied reviews, hot leads, or next campaign..."
            className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
          />
          <Button type="submit" disabled={!question.trim()} loading={ask.isPending}>
            <Send className="size-4" /> Ask
          </Button>
        </form>

        {/* Grounded Transcript */}
        <div className="mt-4 space-y-4">
          {turns.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
              <Bot className="mx-auto size-8 text-brand-500" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                Ask anything about {c.businessName}&apos;s live numbers
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Every answer cites real workspace metrics and lets you propose 1-tap actions through the Approval Gate.
              </p>
            </div>
          ) : (
            turns.map((t) => (
              <div key={t.id} className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-brand-700">Q: {t.question}</p>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {t.intent.replace(/_/g, " ")}
                  </span>
                </div>

                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">{t.answer}</p>

                {/* Live Evidence Citations */}
                {t.citations.length > 0 && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-4">
                    {t.citations.slice(0, 4).map((cit, idx) => (
                      <div key={idx} className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2">
                        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-500">
                          <Database className="size-3 text-brand-500" /> {cit.label}
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-slate-900">{cit.value}</p>
                        <p className="truncate text-[10px] text-slate-500" title={cit.detail}>
                          {cit.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* 1-Tap Recommended Agent Actions */}
                {t.recommendedActions.length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Recommended 1-Tap Actions
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {t.recommendedActions.map((act, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/50 px-3 py-2"
                        >
                          <div>
                            <p className="text-xs font-semibold text-slate-900">{act.title}</p>
                            <p className="text-[11px] text-slate-500">{act.rationale}</p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              loading={proposeAction.isPending}
                              onClick={() => proposeAction.mutate(act)}
                            >
                              <Zap className="size-3.5" /> Propose via Gate
                            </Button>
                            <button
                              type="button"
                              onClick={() => navigate(act.route)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Open <ArrowRight className="size-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Follow-Up Chips */}
                {t.followUps.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {t.followUps.map((f, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={ask.isPending}
                        onClick={() => submitQuestion(f)}
                        className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:border-brand-400 hover:text-brand-700 disabled:opacity-50"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
