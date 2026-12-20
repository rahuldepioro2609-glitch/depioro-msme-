import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, ShieldCheck, Sparkles, Star, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Spinner, cx, errorText, useToast } from "./ui";

interface TopicStat {
  topic: string;
  mentions: number;
  positive: number;
  neutral: number;
  negative: number;
  positivePct: number;
}

interface ReputationHealthPayload {
  generatedAt: string;
  report: {
    healthScore: number;
    grade: "A+" | "A" | "B" | "C" | "D";
    label: string;
    totalReviews: number;
    avgRating: number | null;
    replyRatePct: number;
    repliedCount: number;
    pendingCount: number;
    urgentUnrepliedCount: number;
    recent30dCount: number;
    sentiment: {
      positive: number;
      neutral: number;
      negative: number;
      positivePct: number;
      avgSentimentScore: number;
    };
    starDistribution: Array<{ stars: 5 | 4 | 3 | 2 | 1; count: number; pct: number }>;
    topics: TopicStat[];
    topPraiseTopics: TopicStat[];
    topComplaintTopics: TopicStat[];
  };
}

export function ReputationHealthCard() {
  const toast = useToast();
  const [exporting, setExporting] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["ai-reviews-intelligence"],
    queryFn: () => api<ReputationHealthPayload>("/ai/reviews/intelligence"),
  });

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/ai/reviews/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error("Export failed");
      const csv = await res.text();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-reviews-intelligence.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast(tr("Reviews intelligence CSV downloaded"), "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setExporting(false);
    }
  };

  if (isLoading || !data) {
    return (
      <Card className="p-5">
        <Spinner />
      </Card>
    );
  }

  const r = data.report;
  const gradeColor =
    r.healthScore >= 80 ? "green" : r.healthScore >= 65 ? "brand" : r.healthScore >= 50 ? "amber" : "red";

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="size-4 text-brand-600" />
            <h2 className="font-semibold">{tr("Reputation Health & Sentiment Intelligence")}</h2>
            <Badge color={gradeColor}>
              {r.healthScore}/100 · {tr("Grade")} {r.grade}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {r.label} · {tr("English & Hinglish sentiment scoring, star distribution, and customer topic insights.")}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={handleExportCsv} loading={exporting} disabled={r.totalReviews === 0}>
          <Download className="size-3.5" /> {tr("Export CSV")}
        </Button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Avg Rating")}</p>
          <p className="mt-1 flex items-center gap-1 text-xl font-bold text-slate-900">
            <Star className="size-4 fill-amber-400 text-amber-400" />
            {r.avgRating != null ? r.avgRating.toFixed(1) : "—"}
          </p>
          <p className="text-[11px] text-slate-500">{r.totalReviews} {tr("total reviews")}</p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Reply Rate")}</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{r.replyRatePct}%</p>
          <p className="text-[11px] text-slate-500">{r.repliedCount}/{r.totalReviews} {tr("replied")}</p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Positive Sentiment")}</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{r.sentiment.positivePct}%</p>
          <p className="text-[11px] text-slate-500">
            {r.sentiment.positive} pos · {r.sentiment.neutral} neu · {r.sentiment.negative} neg
          </p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Urgent Unreplied")}</p>
          <p className={cx("mt-1 text-xl font-bold", r.urgentUnrepliedCount > 0 ? "text-red-600" : "text-emerald-700")}>
            {r.urgentUnrepliedCount}
          </p>
          <p className="text-[11px] text-slate-500">{r.recent30dCount} {tr("reviews in last 30d")}</p>
        </div>
      </div>

      {r.totalReviews > 0 && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-100 p-3.5">
            <p className="mb-2.5 text-xs font-semibold text-slate-700">{tr("Star Distribution")}</p>
            <div className="space-y-1.5">
              {r.starDistribution.map((s) => (
                <div key={s.stars} className="flex items-center gap-2 text-xs">
                  <span className="w-7 font-semibold text-slate-700">{s.stars}★</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cx("h-full rounded-full", s.stars >= 4 ? "bg-emerald-500" : s.stars === 3 ? "bg-amber-400" : "bg-red-500")}
                      style={{ width: `${s.pct}%` }}
                    />
                  </div>
                  <span className="w-12 text-right text-slate-500">{s.count} ({s.pct}%)</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 p-3.5">
            <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Sparkles className="size-3.5 text-brand-600" /> {tr("Customer Topic Breakdown")}
            </p>
            {r.topics.length === 0 ? (
              <p className="text-xs text-slate-500">{tr("Add or sync reviews with text to extract customer service topics.")}</p>
            ) : (
              <div className="space-y-2">
                {r.topics.slice(0, 5).map((t) => (
                  <div key={t.topic} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800">{t.topic}</span>
                    <div className="flex items-center gap-2">
                      {t.positive > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-700">
                          <ThumbsUp className="size-3" /> {t.positive}
                        </span>
                      )}
                      {t.negative > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-red-600">
                          <ThumbsDown className="size-3" /> {t.negative}
                        </span>
                      )}
                      <span className="text-slate-400">({t.mentions})</span>
                    </div>
                  </div>
                ))}
                {r.topComplaintTopics.length > 0 && (
                  <p className="mt-2 flex items-center gap-1 text-[11px] text-amber-700">
                    <AlertTriangle className="size-3 shrink-0" />
                    {tr("Top improvement area:")} <strong>{r.topComplaintTopics[0].topic}</strong>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
