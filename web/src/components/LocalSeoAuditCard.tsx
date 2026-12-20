import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ClipboardCheck, Download, RefreshCw, Sparkles, XCircle } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Spinner, cx } from "./ui";
import { api, downloadFromApi } from "../lib/api";

interface LocalSeoCheck {
  id: string;
  pillar: string;
  label: string;
  passed: boolean;
  points: number;
  maxPoints: number;
  impact: "HIGH" | "MEDIUM" | "LOW";
  tip: string;
}

interface LocalSeoPillarSummary {
  id: string;
  title: string;
  score: number;
  maxScore: number;
  passedCount: number;
  totalCount: number;
  checks: LocalSeoCheck[];
}

interface LocalSeoAuditResponse {
  businessName: string;
  checkedAt: string;
  report: {
    score: number;
    maxScore: number;
    grade: "A+" | "A" | "B" | "C" | "D";
    label: string;
    totalChecks: number;
    passedChecks: number;
    failedChecks: number;
    pillars: LocalSeoPillarSummary[];
    quickWins: LocalSeoCheck[];
  };
}

export function LocalSeoAuditCard() {
  const [selectedPillar, setSelectedPillar] = useState<string>("ALL");
  const [filter, setFilter] = useState<"ALL" | "FAILED" | "PASSED">("ALL");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["ai-local-seo-audit"],
    queryFn: () => api<LocalSeoAuditResponse>("/ai/local-seo-audit"),
  });

  if (isLoading || !data) {
    return (
      <Card className="p-5">
        <Spinner />
      </Card>
    );
  }

  const { report } = data;
  const gradeColor = report.score >= 80 ? "green" : report.score >= 55 ? "amber" : "red";

  const visibleChecks = report.pillars
    .filter((p) => selectedPillar === "ALL" || p.id === selectedPillar)
    .flatMap((p) => p.checks)
    .filter((c) => (filter === "ALL" ? true : filter === "PASSED" ? c.passed : !c.passed));

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <ClipboardCheck className="size-5" />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900">Deep 40-Point Local SEO Audit</h3>
            <p className="text-xs text-slate-500">
              Real-time diagnostic across GBP foundation, activity, media, reviews, keywords &amp; Geo-Grid visibility
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge color={gradeColor}>
            Grade {report.grade} · {report.score}/{report.maxScore}
          </Badge>
          <Badge>{report.passedChecks}/{report.totalChecks} passed</Badge>
          <Button size="sm" variant="secondary" onClick={() => refetch()} loading={isFetching}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
          <button type="button" onClick={() => void downloadFromApi("/api/ai/local-seo-audit/export")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="size-3.5" /> Export .md
          </button>
        </div>
      </div>

      {/* 5 Pillar Score Cards */}
      <div className="grid gap-2.5 sm:grid-cols-5">
        {report.pillars.map((p) => {
          const pct = Math.round((p.score / p.maxScore) * 100);
          const active = selectedPillar === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedPillar(active ? "ALL" : p.id)}
              className={cx(
                "rounded-xl border p-3 text-left transition",
                active
                  ? "border-brand-500 bg-brand-50/50 ring-1 ring-brand-500"
                  : "border-slate-200 bg-slate-50/50 hover:border-slate-300",
              )}
            >
              <p className="truncate text-xs font-semibold text-slate-800">{p.title}</p>
              <p className="mt-1 text-base font-extrabold text-slate-900">
                {p.score}
                <span className="text-xs font-normal text-slate-400">/{p.maxScore}</span>
              </p>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={cx(
                    "h-full rounded-full",
                    pct >= 75 ? "bg-emerald-500" : pct >= 50 ? "bg-amber-500" : "bg-red-500",
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-slate-500">
                {p.passedCount}/{p.totalCount} checks
              </p>
            </button>
          );
        })}
      </div>

      {/* Top Quick Wins */}
      {report.quickWins.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-900">
            <Sparkles className="size-3.5 text-amber-600" /> Top Quick Wins (Highest Point Impact)
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {report.quickWins.map((w) => (
              <div key={w.id} className="rounded-lg bg-white/80 px-2.5 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{w.label}</span>
                  <Badge color="brand">+{w.maxPoints} pts</Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">{w.tip}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar + Checklist */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap gap-1.5">
          {(["ALL", "FAILED", "PASSED"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cx(
                "rounded-lg px-2.5 py-1 text-xs font-medium transition",
                filter === f ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
              )}
            >
              {f === "ALL"
                ? `All (${report.totalChecks})`
                : f === "FAILED"
                  ? `Action Needed (${report.failedChecks})`
                  : `Passed (${report.passedChecks})`}
            </button>
          ))}
        </div>
        {selectedPillar !== "ALL" && (
          <button
            type="button"
            onClick={() => setSelectedPillar("ALL")}
            className="text-xs font-medium text-brand-600 hover:underline"
          >
            Show all 5 pillars
          </button>
        )}
      </div>

      <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto pr-1">
        {visibleChecks.map((c) => (
          <li key={c.id} className="flex items-start gap-2.5 py-2.5 text-xs">
            {c.passed ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="mt-0.5 size-4 shrink-0 text-red-500" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className={cx("font-medium", c.passed ? "text-slate-700" : "text-slate-900")}>{c.label}</span>
                <span className="shrink-0 font-semibold text-slate-500">
                  {c.points}/{c.maxPoints} pts
                </span>
              </div>
              {!c.passed && <p className="mt-0.5 text-[11px] text-slate-500">{c.tip}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
