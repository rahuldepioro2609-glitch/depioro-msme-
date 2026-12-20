import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Download, Flame, ListChecks, Sparkles } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, cx, errorText, useToast } from "./ui";
import { api, post, tokenStore, apiFetch } from "../lib/api";
import { tr } from "../lib/i18n";

type PriorityQuadrant = "QUICK_WIN" | "MAJOR_PROJECT" | "FILL_IN" | "MONITOR";

interface SeoActionItem {
  key: string;
  title: string;
  description: string;
  category: "GBP" | "CITATIONS" | "SCHEMA" | "KEYWORDS" | "GEOGRID" | "REPUTATION";
  impact: "HIGH" | "MEDIUM" | "LOW";
  effort: "LOW" | "MEDIUM" | "HIGH";
  quadrant: PriorityQuadrant;
  sprintWeek: 1 | 2 | 3 | 4;
  estimatedPoints: number;
  completed: boolean;
  completedAt: string | null;
}

interface ActionPlanResponse {
  generatedAt: string;
  plan: {
    summary: {
      totalTasks: number;
      completedTasks: number;
      completionPct: number;
      quickWinsCount: number;
      quickWinsRemaining: number;
      potentialScoreLift: number;
      quadrantCounts: Record<PriorityQuadrant, number>;
    };
    tasks: SeoActionItem[];
  };
}

const QUADRANT_META: Record<PriorityQuadrant, { label: string; color: "green" | "brand" | "amber" | "gray" }> = {
  QUICK_WIN: { label: "Quick Win", color: "green" },
  MAJOR_PROJECT: { label: "Major Project", color: "brand" },
  FILL_IN: { label: "Fill-In", color: "amber" },
  MONITOR: { label: "Monitor", color: "gray" },
};

export function LocalSeoActionPlanCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<"ALL" | PriorityQuadrant>("ALL");

  const { data } = useQuery({
    queryKey: ["ai-local-seo-action-plan"],
    queryFn: () => api<ActionPlanResponse>("/ai/local-seo/action-plan"),
  });

  const toggle = useMutation({
    mutationFn: (taskKey: string) =>
      post<{ taskKey: string; completed: boolean }>(`/ai/local-seo/action-plan/${encodeURIComponent(taskKey)}/toggle`),
    onSuccess: (r) => {
      toast(r.completed ? tr("Sprint task marked complete") : tr("Sprint task reopened"), "success");
      qc.invalidateQueries({ queryKey: ["ai-local-seo-action-plan"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (!data) return null;
  const { summary, tasks } = data.plan;
  const visible = filter === "ALL" ? tasks : tasks.filter((t) => t.quadrant === filter);

  const downloadSprint = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/ai/local-seo/action-plan/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Could not download sprint checklist");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-30day-local-seo-sprint.md";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  return (
    <Card className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ListChecks className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">{tr("30-Day Local SEO Action Plan & Priority Matrix")}</h3>
              <Badge color={summary.completionPct >= 75 ? "green" : "brand"}>{summary.completionPct}% done</Badge>
            </div>
            <p className="text-xs text-slate-500">
              {tr("Prioritized by Impact × Effort from your Audit, Citations, Schema, Keywords, Geo-Grid & Competitor Radar.")}
            </p>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={downloadSprint}>
          <Download className="size-3.5" /> {tr("Download Sprint (.md)")}
        </Button>
      </div>

      {/* Progress & Lift Strip */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
          <p className="text-[11px] text-slate-500">{tr("Sprint Progress")}</p>
          <p className="text-base font-extrabold text-slate-900">
            {summary.completedTasks}/{summary.totalTasks}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 px-3 py-2">
          <p className="flex items-center gap-1 text-[11px] text-emerald-700">
            <Flame className="size-3" /> {tr("Quick Wins Left")}
          </p>
          <p className="text-base font-extrabold text-emerald-800">{summary.quickWinsRemaining}</p>
        </div>
        <div className="rounded-xl border border-brand-100 bg-brand-50/40 px-3 py-2">
          <p className="flex items-center gap-1 text-[11px] text-brand-700">
            <Sparkles className="size-3" /> {tr("Est. Score Lift")}
          </p>
          <p className="text-base font-extrabold text-brand-900">+{summary.potentialScoreLift} pts</p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
          <p className="text-[11px] text-slate-500">{tr("Major Projects")}</p>
          <p className="text-base font-extrabold text-slate-900">{summary.quadrantCounts.MAJOR_PROJECT}</p>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all"
          style={{ width: `${summary.completionPct}%` }}
        />
      </div>

      {/* Quadrant Filter Pills */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {(
          [
            ["ALL", `All (${summary.totalTasks})`],
            ["QUICK_WIN", `Quick Wins (${summary.quadrantCounts.QUICK_WIN})`],
            ["MAJOR_PROJECT", `Major Projects (${summary.quadrantCounts.MAJOR_PROJECT})`],
            ["FILL_IN", `Fill-Ins (${summary.quadrantCounts.FILL_IN})`],
            ["MONITOR", `Monitor (${summary.quadrantCounts.MONITOR})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cx(
              "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition",
              filter === key
                ? "border-brand-600 bg-brand-600 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Interactive Sprint Checklist */}
      <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-100">
        {visible.length === 0 ? (
          <p className="px-3 py-5 text-center text-xs text-slate-500">{tr("No tasks in this quadrant.")}</p>
        ) : (
          visible.map((t) => {
            const qMeta = QUADRANT_META[t.quadrant];
            return (
              <div
                key={t.key}
                className={cx(
                  "flex items-start gap-3 p-3 transition",
                  t.completed ? "bg-slate-50/70 opacity-75" : "bg-white",
                )}
              >
                <button
                  type="button"
                  onClick={() => toggle.mutate(t.key)}
                  disabled={toggle.isPending}
                  aria-label={t.completed ? tr("Mark incomplete") : tr("Mark complete")}
                  className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-600"
                >
                  {t.completed ? (
                    <CheckCircle2 className="size-5 text-emerald-600" />
                  ) : (
                    <Circle className="size-5" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className={cx("text-xs font-bold", t.completed ? "text-slate-500 line-through" : "text-slate-900")}>
                      {t.title}
                    </p>
                    <Badge color={qMeta.color}>{qMeta.label}</Badge>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      Week {t.sprintWeek}
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                      +{t.estimatedPoints} pts
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">{t.description}</p>
                  <p className="mt-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                    {t.category} · Impact: {t.impact} · Effort: {t.effort}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}
