import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Download,
  Heart,
  MessageSquare,
  RefreshCw,
  Share2,
  TrendingUp,
} from "lucide-react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Card, useToast } from "./ui";

interface RankedSocialPost {
  id: string;
  headline: string;
  format: "SINGLE_IMAGE" | "CAROUSEL" | "REEL";
  channels: ("FACEBOOK" | "INSTAGRAM")[];
  publishedAt: string;
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  engagements: number;
  engagementRatePct: number;
  synced: boolean;
}

interface SocialAnalyticsResponse {
  provider: string;
  windowDays: number;
  totals: {
    posts: number;
    syncedPosts: number;
    reach: number;
    impressions: number;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    engagements: number;
    avgEngagementRatePct: number;
  };
  deltas: {
    postsDeltaPct: number | null;
    reachDeltaPct: number | null;
    engagementsDeltaPct: number | null;
  };
  byChannel: Array<{
    channel: "FACEBOOK" | "INSTAGRAM";
    posts: number;
    reach: number;
    engagements: number;
    engagementRatePct: number;
  }>;
  byFormat: Array<{
    format: "SINGLE_IMAGE" | "CAROUSEL" | "REEL";
    posts: number;
    avgReach: number;
    avgEngagements: number;
    engagementRatePct: number;
  }>;
  topPosts: RankedSocialPost[];
  insights: string[];
}

function DeltaPill({ value }: { value: number | null }) {
  if (value === null) return null;
  const positive = value >= 0;
  return (
    <span
      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
        positive
          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
          : "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
      }`}
    >
      {positive ? "+" : ""}
      {value}%
    </span>
  );
}

export function SocialAnalyticsCard() {
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const toast = useToast();
  const qc = useQueryClient();
  const [days, setDays] = useState<7 | 30 | 90>(30);

  const { data, isLoading } = useQuery({
    queryKey: ["meta-social-analytics", days],
    queryFn: () => api<SocialAnalyticsResponse>(`/meta-social/analytics?days=${days}`),
  });

  const syncMut = useMutation({
    mutationFn: () =>
      api<{ ok: boolean; syncedCount: number; errorCount: number }>("/meta-social/analytics/sync", {
        method: "POST",
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["meta-social-analytics"] });
      toast(
        res.syncedCount > 0
          ? `Synced insights for ${res.syncedCount} published post${res.syncedCount > 1 ? "s" : ""}`
          : "No published posts to sync yet",
        "success",
      );
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const handleExportCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch(`/api/meta-social/analytics/export?days=${days}`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-social-analytics-${days}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Export failed", "error");
    }
  };

  const totals = data?.totals ?? {
    posts: 0,
    syncedPosts: 0,
    reach: 0,
    impressions: 0,
    likes: 0,
    comments: 0,
    shares: 0,
    saves: 0,
    engagements: 0,
    avgEngagementRatePct: 0,
  };

  const maxFormatReach = Math.max(1, ...(data?.byFormat ?? []).map((f) => f.avgReach));

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-brand-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Social Performance & Engagement Analytics
            </h3>
            <Badge color="indigo">{days}d Period-over-Period</Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Track Facebook & Instagram reach, likes, comments, shares, saves, format benchmarks, and top performing posts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-xs">
            {([7, 30, 90] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setDays(w)}
                className={`px-2.5 py-1.5 font-medium transition ${
                  days === w
                    ? "bg-brand-600 text-white"
                    : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50"
                }`}
              >
                {w}d
              </button>
            ))}
          </div>
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5 mr-1" /> CSV
          </Button>
          <Button
            size="sm"
            variant="brand"
            onClick={() => syncMut.mutate()}
            disabled={!canManage || syncMut.isPending}
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${syncMut.isPending ? "animate-spin" : ""}`} />
            {syncMut.isPending ? "Syncing…" : "Sync Insights"}
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-slate-500">Total Reach</span>
            <DeltaPill value={data?.deltas.reachDeltaPct ?? null} />
          </div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            {totals.reach.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-slate-500">Engagements</span>
            <DeltaPill value={data?.deltas.engagementsDeltaPct ?? null} />
          </div>
          <div className="text-lg font-bold text-indigo-600 mt-0.5">
            {totals.engagements.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Avg Engagement Rate</div>
          <div className="text-lg font-bold text-emerald-600 mt-0.5">
            {totals.avgEngagementRatePct}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-slate-500">Published Posts</span>
            <DeltaPill value={data?.deltas.postsDeltaPct ?? null} />
          </div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            {totals.posts}
          </div>
        </div>
      </div>

      {/* Actionable Insights */}
      {data?.insights.length ? (
        <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20 p-3 space-y-1">
          <div className="text-xs font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" /> Performance Highlights
          </div>
          {data.insights.map((tip, idx) => (
            <div key={idx} className="text-xs text-slate-700 dark:text-slate-300">
              • {tip}
            </div>
          ))}
        </div>
      ) : null}

      {/* Channel & Format Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Channel Breakdown
          </div>
          {(data?.byChannel ?? []).map((row) => (
            <div key={row.channel} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <Badge color={row.channel === "INSTAGRAM" ? "pink" : "blue"}>
                  {row.channel === "INSTAGRAM" ? "Instagram" : "Facebook"}
                </Badge>
                <span className="text-slate-500">{row.posts} posts</span>
              </div>
              <div className="text-right">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {row.reach.toLocaleString("en-IN")} reach
                </span>
                <span className="text-slate-400 mx-1.5">·</span>
                <span className="text-emerald-600 font-medium">{row.engagementRatePct}% ER</span>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Format Performance (Avg Reach)
          </div>
          {(data?.byFormat ?? []).map((row) => (
            <div key={row.format} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {row.format.replace("_", " ")} ({row.posts})
                </span>
                <span className="text-slate-600 dark:text-slate-400">
                  {row.avgReach.toLocaleString("en-IN")} avg reach · {row.engagementRatePct}% ER
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-brand-600"
                  style={{ width: `${Math.min(100, Math.round((row.avgReach / maxFormatReach) * 100))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Top Performing Posts */}
      {isLoading ? (
        <div className="text-xs text-slate-500 py-3">Loading analytics…</div>
      ) : data?.topPosts.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-3 font-medium">Top Post</th>
                <th className="py-2 px-2 font-medium">Format</th>
                <th className="py-2 px-2 font-medium text-right">Reach</th>
                <th className="py-2 px-2 font-medium text-right">Engagement</th>
                <th className="py-2 pl-2 font-medium text-right">ER %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {data.topPosts.slice(0, 6).map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[240px]">
                      {p.headline}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {p.channels.join(" + ") || "Social"}
                    </div>
                  </td>
                  <td className="py-2.5 px-2">
                    <Badge color={p.format === "REEL" ? "pink" : p.format === "CAROUSEL" ? "indigo" : "slate"}>
                      {p.format.replace("_", " ")}
                    </Badge>
                  </td>
                  <td className="py-2.5 px-2 text-right font-medium text-slate-800 dark:text-slate-200">
                    {p.reach.toLocaleString("en-IN")}
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <div className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-0.5">
                        <Heart className="w-3 h-3 text-pink-500" /> {p.likes}
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <MessageSquare className="w-3 h-3 text-indigo-500" /> {p.comments}
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <Share2 className="w-3 h-3 text-emerald-500" /> {p.shares}
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 pl-2 text-right font-semibold text-emerald-600">
                    {p.engagementRatePct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Card>
  );
}
