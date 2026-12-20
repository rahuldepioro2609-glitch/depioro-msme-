import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Check, Clock, Download, ExternalLink, Flame, SlidersHorizontal, Sparkles, Target, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { api, put, tokenStore, apiFetch } from "../lib/api";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, cx, errorText, useToast } from "./ui";

interface MonthlyVelocityBucket {
  month: string;
  label: string;
  count: number;
  avgRating: number | null;
  positiveCount: number;
  negativeCount: number;
}

interface CompetitorBenchmarkRow {
  rank: number;
  name: string;
  isYou: boolean;
  rating: number | null;
  reviewCount: number;
  bayesianScore: number;
  distanceKm: number | null;
  mapsUrl: string | null;
  ratingGapVsYou: number | null;
  reviewGapVsYou: number;
}

interface ReviewBenchmarkResponse {
  generatedAt: string;
  goal: { monthlyTarget: number; targetRating: number };
  velocity: {
    totalReviews: number;
    currentAvgRating: number | null;
    last7d: number;
    last30d: number;
    prev30d: number;
    last90d: number;
    velocityPerWeek: number;
    velocityPerMonth: number;
    momGrowthPct: number | null;
    momentum: "ACCELERATING" | "STEADY" | "SLOWING" | "STALLED";
    avgResponseHours: number | null;
    goal: { monthlyTarget: number; targetRating: number };
    goalProgressPct: number;
    fiveStarNeededForTargetRating: number | null;
    monthlySeries: MonthlyVelocityBucket[];
  };
  benchmark: {
    yourRatingRank: number;
    yourVolumeRank: number;
    totalEntities: number;
    marketAvgRating: number | null;
    marketAvgReviews: number;
    leaderName: string | null;
    leaderRating: number | null;
    leaderReviews: number;
    reviewsToBeatMarketAvg: number;
    reviewsToBeatLeader: number;
    monthsToOvertakeMarketAvg: number | null;
    monthsToOvertakeLeader: number | null;
    recommendedMonthlyPace: number;
    leaderboard: CompetitorBenchmarkRow[];
    insights: string[];
  };
  hasCompetitorSnapshot: boolean;
  snapshotDate: string | null;
  sample: boolean;
}

export function ReviewBenchmarkVelocityCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editingGoal, setEditingGoal] = useState(false);
  const [monthlyTarget, setMonthlyTarget] = useState("10");
  const [targetRating, setTargetRating] = useState("4.5");
  const [exporting, setExporting] = useState(false);

  const { data } = useQuery({
    queryKey: ["ai-reviews-benchmark"],
    queryFn: () => api<ReviewBenchmarkResponse>("/ai/reviews/benchmark"),
  });

  const saveGoal = useMutation({
    mutationFn: () =>
      put<ReviewBenchmarkResponse>("/ai/reviews/benchmark/goal", {
        monthlyTarget: Math.max(1, Math.min(500, Math.round(Number(monthlyTarget) || 10))),
        targetRating: Math.max(3, Math.min(5, Number(targetRating) || 4.5)),
      }),
    onSuccess: () => {
      toast(tr("Review velocity goal updated"));
      setEditingGoal(false);
      qc.invalidateQueries({ queryKey: ["ai-reviews-benchmark"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExport = async () => {
    setExporting(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/ai/reviews/benchmark/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error("Export failed");
      const csv = await res.text();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-review-benchmark.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast(tr("Review benchmark CSV downloaded"), "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setExporting(false);
    }
  };

  if (!data) return null;
  const { velocity, benchmark, goal, hasCompetitorSnapshot } = data;
  const maxMonthCount = Math.max(1, ...velocity.monthlySeries.map((m) => m.count));

  const momentumBadge =
    velocity.momentum === "ACCELERATING"
      ? { color: "green" as const, label: tr("Accelerating"), icon: TrendingUp }
      : velocity.momentum === "STEADY"
        ? { color: "brand" as const, label: tr("Steady"), icon: Flame }
        : velocity.momentum === "SLOWING"
          ? { color: "amber" as const, label: tr("Slowing"), icon: TrendingDown }
          : { color: "red" as const, label: tr("Stalled"), icon: TrendingDown };

  const MomentumIcon = momentumBadge.icon;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <Award className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900">
                {tr("Review Velocity & Competitor Benchmark")}
              </h2>
              <Badge color={momentumBadge.color}>
                <MomentumIcon className="mr-1 inline size-3" />
                {momentumBadge.label}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr("Track 6-month review pace, reply speed, 5★ target math, and Bayesian ranking vs nearby rivals.")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setMonthlyTarget(String(goal.monthlyTarget));
              setTargetRating(String(goal.targetRating));
              setEditingGoal((v) => !v);
            }}
          >
            <SlidersHorizontal className="size-3.5" /> {tr("Goals")}
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExport} loading={exporting}>
            <Download className="size-3.5" /> {tr("Export CSV")}
          </Button>
        </div>
      </div>

      {/* Inline Goal Editor */}
      {editingGoal && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveGoal.mutate();
          }}
          className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-3 sm:items-end"
        >
          <Field label={tr("Monthly Review Target")}>
            <Input
              type="number"
              min={1}
              max={500}
              value={monthlyTarget}
              onChange={(e) => setMonthlyTarget(e.target.value)}
            />
          </Field>
          <Field label={tr("Target Star Rating (3.0–5.0)")}>
            <Input
              type="number"
              step="0.1"
              min={3.0}
              max={5.0}
              value={targetRating}
              onChange={(e) => setTargetRating(e.target.value)}
            />
          </Field>
          <Button type="submit" loading={saveGoal.isPending}>
            <Check className="size-3.5" /> {tr("Save Goals")}
          </Button>
        </form>
      )}

      {/* Velocity KPI Strip */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("30-Day Pace")}</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-extrabold text-slate-900">{velocity.last30d}</span>
            <span className="text-xs text-slate-500">/mo</span>
            {velocity.momGrowthPct != null && (
              <span
                className={cx(
                  "text-xs font-bold",
                  velocity.momGrowthPct > 0
                    ? "text-emerald-600"
                    : velocity.momGrowthPct < 0
                      ? "text-red-600"
                      : "text-slate-500",
                )}
              >
                {velocity.momGrowthPct > 0 ? `+${velocity.momGrowthPct}%` : `${velocity.momGrowthPct}%`}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            {velocity.velocityPerWeek}/wk · {velocity.last7d} {tr("this week")}
          </p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Monthly Goal")}</p>
            <Target className="size-3.5 text-indigo-500" />
          </div>
          <p className="mt-1 text-xl font-extrabold text-indigo-700">{velocity.goalProgressPct}%</p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${velocity.goalProgressPct}%` }}
            />
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {velocity.last30d} / {goal.monthlyTarget} {tr("reviews")}
          </p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Avg Reply Speed")}</p>
            <Clock className="size-3.5 text-emerald-600" />
          </div>
          <p className="mt-1 text-xl font-extrabold text-slate-900">
            {velocity.avgResponseHours != null ? `${velocity.avgResponseHours}h` : "—"}
          </p>
          <p className="text-[11px] text-slate-500">
            {velocity.avgResponseHours != null
              ? velocity.avgResponseHours <= 24
                ? tr("Fast (<24h SLA)")
                : tr("Aim for <24h")
              : tr("No replied timestamps yet")}
          </p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {tr("To Reach {r}★", { r: goal.targetRating.toFixed(1) })}
          </p>
          <p className="mt-1 text-xl font-extrabold text-amber-600">
            {velocity.fiveStarNeededForTargetRating === 0
              ? tr("Achieved")
              : velocity.fiveStarNeededForTargetRating != null
                ? `+${velocity.fiveStarNeededForTargetRating} 5★`
                : "—"}
          </p>
          <p className="text-[11px] text-slate-500">
            {velocity.currentAvgRating != null
              ? tr("Current avg: {r}★", { r: velocity.currentAvgRating.toFixed(2) })
              : tr("Add reviews to calculate")}
          </p>
        </div>
      </div>

      {/* 6-Month Velocity Bar Chart */}
      <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/50 p-3.5">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-700">{tr("6-Month Review Velocity")}</span>
          <span className="text-slate-500">
            {tr("{n} reviews in last 90 days", { n: velocity.last90d })}
          </span>
        </div>
        <div className="grid grid-cols-6 gap-2 pt-2">
          {velocity.monthlySeries.map((m) => {
            const pct = Math.max(8, Math.round((m.count / maxMonthCount) * 100));
            return (
              <div key={m.month} className="flex flex-col items-center">
                <span className="mb-1 text-[11px] font-bold text-slate-700">{m.count}</span>
                <div className="flex h-20 w-full items-end justify-center rounded-lg bg-slate-100/90 p-1">
                  <div
                    className={cx(
                      "w-full rounded-md transition-all",
                      m.count > 0 ? "bg-indigo-500" : "bg-slate-200",
                    )}
                    style={{ height: `${m.count > 0 ? pct : 8}%` }}
                    title={`${m.label}: ${m.count} reviews${m.avgRating ? ` (${m.avgRating}★)` : ""}`}
                  />
                </div>
                <span className="mt-1 text-[11px] font-medium text-slate-500">{m.label}</span>
                <span className="text-[10px] text-amber-600">{m.avgRating != null ? `${m.avgRating}★` : "—"}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Competitor Review Leaderboard */}
      <div className="mt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            {tr("Local Competitor Review Benchmark")}
          </h3>
          {hasCompetitorSnapshot && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>
                {tr("Rating Rank")}: <strong>#{benchmark.yourRatingRank}/{benchmark.totalEntities}</strong>
              </span>
              <span>·</span>
              <span>
                {tr("Volume Rank")}: <strong>#{benchmark.yourVolumeRank}/{benchmark.totalEntities}</strong>
              </span>
              {benchmark.monthsToOvertakeLeader != null && benchmark.reviewsToBeatLeader > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-indigo-700">
                    {tr("ETA to #1: ~{m} mo", { m: benchmark.monthsToOvertakeLeader })}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {!hasCompetitorSnapshot ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-600">
            {tr("Run a Competitor Analysis in the Competitors tab to compare your star rating, review volume, and overtake ETA against nearby local rivals.")}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200/80">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">{tr("Business")}</th>
                  <th className="px-3 py-2">{tr("Rating")}</th>
                  <th className="px-3 py-2">{tr("Reviews")}</th>
                  <th className="px-3 py-2">{tr("Bayesian")}</th>
                  <th className="px-3 py-2">{tr("Gap vs You")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {benchmark.leaderboard.slice(0, 8).map((row) => (
                  <tr
                    key={`${row.rank}-${row.name}`}
                    className={cx(row.isYou ? "bg-indigo-50/60 font-semibold" : "bg-white")}
                  >
                    <td className="px-3 py-2 font-bold text-slate-700">#{row.rank}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-slate-900">{row.name}</span>
                        {row.isYou && <Badge color="brand">{tr("You")}</Badge>}
                        {!row.isYou && row.mapsUrl && (
                          <a
                            href={row.mapsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-slate-400 hover:text-indigo-600"
                            title={tr("View on Google Maps")}
                          >
                            <ExternalLink className="size-3" />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-amber-600">
                      {row.rating != null ? `${row.rating.toFixed(1)}★` : "—"}
                    </td>
                    <td className="px-3 py-2 text-slate-800">{row.reviewCount}</td>
                    <td className="px-3 py-2 text-slate-600">{row.bayesianScore.toFixed(2)}</td>
                    <td className="px-3 py-2">
                      {row.isYou ? (
                        <span className="text-slate-400">—</span>
                      ) : row.reviewGapVsYou > 0 ? (
                        <span className="font-semibold text-red-600">+{row.reviewGapVsYou} ahead</span>
                      ) : row.reviewGapVsYou < 0 ? (
                        <span className="font-semibold text-emerald-600">{Math.abs(row.reviewGapVsYou)} behind</span>
                      ) : (
                        <span className="text-slate-500">{tr("Tied")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quantified Insights */}
      {benchmark.insights.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {benchmark.insights.map((ins, i) => (
            <div
              key={i}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50/80 px-2.5 py-1 text-xs font-medium text-amber-950"
            >
              <Sparkles className="size-3 shrink-0 text-amber-600" />
              <span>{ins}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
