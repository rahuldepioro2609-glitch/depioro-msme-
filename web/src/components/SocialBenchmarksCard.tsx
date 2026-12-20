import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FlaskConical, Hash, Plus, Trash2, Trophy, Users } from "lucide-react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Card, Input, useToast } from "./ui";

interface HashtagRow {
  tag: string;
  postsCount: number;
  totalReach: number;
  avgReach: number;
  totalEngagements: number;
  engagementRatePct: number;
  liftVsBaselinePct: number;
}

interface AbVariant {
  postId: string;
  headline: string;
  reach: number;
  engagements: number;
  engagementRatePct: number;
}

interface AbExperiment {
  id: string;
  name: string;
  dimension: "HOOK" | "FORMAT" | "TIME_SLOT" | "HASHTAGS" | "CTA";
  createdAt: string;
  variantA: AbVariant | null;
  variantB: AbVariant | null;
  winner: "VARIANT_A" | "VARIANT_B" | "TIE" | "PENDING";
  liftPct: number;
  zScore: number;
  confidence: "INSUFFICIENT_DATA" | "DIRECTIONAL" | "HIGH_CONFIDENCE";
}

interface SocialCompetitor {
  id: string;
  name: string;
  handle: string;
  platform: "INSTAGRAM" | "FACEBOOK";
  followers: number;
  postsPerWeek: number;
  avgEngagementRatePct: number;
  notes: string;
}

interface BenchmarksResponse {
  hashtags: {
    baselineEngagementRatePct: number;
    trackedHashtags: number;
    rows: HashtagRow[];
  };
  experiments: AbExperiment[];
  competitorBenchmark: {
    workspacePostsPerWeek: number;
    workspaceEngagementRatePct: number;
    rivalAvgPostsPerWeek: number;
    rivalAvgEngagementRatePct: number;
    cadenceDeltaPerWeek: number;
    engagementDeltaPct: number;
    engagementRank: number;
    totalRanked: number;
    competitors: SocialCompetitor[];
    insights: string[];
  };
  publishedPosts: Array<{ id: string; headline: string }>;
}

type TabKey = "hashtags" | "experiments" | "rivals";

export function SocialBenchmarksCard() {
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const toast = useToast();
  const qc = useQueryClient();

  const [tab, setTab] = useState<TabKey>("hashtags");

  // A/B experiment form
  const [expName, setExpName] = useState("");
  const [expDim, setExpDim] = useState<AbExperiment["dimension"]>("HOOK");
  const [variantA, setVariantA] = useState("");
  const [variantB, setVariantB] = useState("");

  // Competitor form
  const [rivalName, setRivalName] = useState("");
  const [rivalHandle, setRivalHandle] = useState("");
  const [rivalPlatform, setRivalPlatform] = useState<"INSTAGRAM" | "FACEBOOK">("INSTAGRAM");
  const [rivalCadence, setRivalCadence] = useState("3");
  const [rivalEr, setRivalEr] = useState("4.5");

  const { data, isLoading } = useQuery({
    queryKey: ["meta-social-benchmarks"],
    queryFn: () => api<BenchmarksResponse>("/meta-social/benchmarks"),
  });

  const createExpMut = useMutation({
    mutationFn: () =>
      api<{ ok: boolean }>("/meta-social/benchmarks/experiments", {
        method: "POST",
        body: JSON.stringify({
          name: expName.trim(),
          dimension: expDim,
          variantAPostId: variantA,
          variantBPostId: variantB,
        }),
      }),
    onSuccess: () => {
      setExpName("");
      setVariantA("");
      setVariantB("");
      qc.invalidateQueries({ queryKey: ["meta-social-benchmarks"] });
      toast("A/B experiment created", "success");
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const deleteExpMut = useMutation({
    mutationFn: (id: string) =>
      api<{ ok: boolean }>(`/meta-social/benchmarks/experiments/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["meta-social-benchmarks"] });
      toast("Experiment removed", "success");
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const saveRivalsMut = useMutation({
    mutationFn: (competitors: SocialCompetitor[]) =>
      api<{ ok: boolean }>("/meta-social/benchmarks/competitors", {
        method: "PUT",
        body: JSON.stringify({ competitors }),
      }),
    onSuccess: () => {
      setRivalName("");
      setRivalHandle("");
      qc.invalidateQueries({ queryKey: ["meta-social-benchmarks"] });
      toast("Social competitors updated", "success");
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const addRival = () => {
    if (!rivalName.trim()) return;
    const current = data?.competitorBenchmark.competitors ?? [];
    const next: SocialCompetitor[] = [
      ...current,
      {
        id: `rival-${Date.now()}`,
        name: rivalName.trim(),
        handle: rivalHandle.trim(),
        platform: rivalPlatform,
        followers: 0,
        postsPerWeek: Number(rivalCadence) || 0,
        avgEngagementRatePct: Number(rivalEr) || 0,
        notes: "",
      },
    ];
    saveRivalsMut.mutate(next);
  };

  const removeRival = (id: string) => {
    const current = data?.competitorBenchmark.competitors ?? [];
    saveRivalsMut.mutate(current.filter((c) => c.id !== id));
  };

  const exportCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/meta-social/benchmarks/export", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-hashtag-attribution.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Hashtag attribution CSV exported", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Export failed", "error");
    }
  };

  const topTag = data?.hashtags.rows[0];
  const highConfCount = (data?.experiments ?? []).filter((e) => e.confidence === "HIGH_CONFIDENCE").length;
  const bench = data?.competitorBenchmark;

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-brand-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Hashtag Attribution, A/B Experiments & Social Rivals
            </h3>
            <Badge color="indigo">Intelligence</Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Attribute engagement lift to individual hashtags, run statistically scored Variant A vs B post experiments, and benchmark cadence against local rivals.
          </p>
        </div>

        <Button size="sm" variant="secondary" onClick={exportCsv}>
          <Download className="w-3.5 h-3.5 mr-1.5" /> Export CSV
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Top Hashtag</div>
          <div className="text-sm font-bold text-indigo-600 truncate">
            {topTag ? `${topTag.tag} (${topTag.engagementRatePct}%)` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Tracked Hashtags</div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {data?.hashtags.trackedHashtags ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">A/B Tests (High Conf.)</div>
          <div className="text-lg font-bold text-emerald-600">
            {data?.experiments.length ?? 0} <span className="text-xs text-slate-500">({highConfCount})</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Local Engagement Rank</div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {bench ? `#${bench.engagementRank} / ${bench.totalRanked}` : "—"}
          </div>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        {(
          [
            { key: "hashtags", label: "Hashtag Attribution", icon: Hash },
            { key: "experiments", label: "A/B Experiments", icon: FlaskConical },
            { key: "rivals", label: "Social Rivals", icon: Users },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              tab === key
                ? "bg-brand-600 text-white"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="text-xs text-slate-500">Loading social benchmarks…</div>
      ) : tab === "hashtags" ? (
        <div className="space-y-2">
          <div className="text-xs text-slate-500">
            Workspace Baseline Engagement Rate:{" "}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {data?.hashtags.baselineEngagementRatePct ?? 0}%
            </span>
          </div>
          {data?.hashtags.rows.length ? (
            <div className="space-y-1.5">
              {data.hashtags.rows.slice(0, 10).map((row) => (
                <div
                  key={row.tag}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{row.tag}</span>
                    <span className="text-slate-500 ml-2">
                      {row.postsCount} post{row.postsCount > 1 ? "s" : ""} · Avg Reach {row.avgReach}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {row.engagementRatePct}% ER
                    </span>
                    <Badge color={row.liftVsBaselinePct >= 0 ? "green" : "amber"}>
                      {row.liftVsBaselinePct >= 0 ? `+${row.liftVsBaselinePct}%` : `${row.liftVsBaselinePct}%`}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-3 text-xs text-slate-500">
              Sync post performance analytics and publish hashtagged posts to see per-hashtag ROI lift.
            </div>
          )}
        </div>
      ) : tab === "experiments" ? (
        <div className="space-y-3">
          {canManage && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/50 dark:bg-slate-900/30">
              <Input
                placeholder="Experiment name (e.g. Festive Hook Test)"
                value={expName}
                onChange={(e) => setExpName(e.target.value)}
              />
              <select
                value={expDim}
                onChange={(e) => setExpDim(e.target.value as AbExperiment["dimension"])}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
              >
                <option value="HOOK">Hook Copy</option>
                <option value="FORMAT">Format (Reel vs Carousel)</option>
                <option value="TIME_SLOT">IST Time Slot</option>
                <option value="HASHTAGS">Hashtag Mix</option>
                <option value="CTA">Call-to-Action</option>
              </select>
              <select
                value={variantA}
                onChange={(e) => setVariantA(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
              >
                <option value="">Select Variant A…</option>
                {(data?.publishedPosts ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.headline}
                  </option>
                ))}
              </select>
              <select
                value={variantB}
                onChange={(e) => setVariantB(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
              >
                <option value="">Select Variant B…</option>
                {(data?.publishedPosts ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.headline}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="brand"
                onClick={() => createExpMut.mutate()}
                disabled={!expName.trim() || !variantA || !variantB || variantA === variantB || createExpMut.isPending}
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Create A/B Test
              </Button>
            </div>
          )}

          {data?.experiments.length ? (
            <div className="space-y-2">
              {data.experiments.map((exp) => (
                <div
                  key={exp.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Trophy className="w-3.5 h-3.5 text-amber-500" />
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{exp.name}</span>
                      <Badge color="slate">{exp.dimension}</Badge>
                      <Badge
                        color={
                          exp.confidence === "HIGH_CONFIDENCE"
                            ? "green"
                            : exp.confidence === "DIRECTIONAL"
                              ? "amber"
                              : "slate"
                        }
                      >
                        {exp.confidence.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge color={exp.winner === "PENDING" ? "slate" : "indigo"}>
                        {exp.winner === "PENDING"
                          ? "Awaiting Metrics"
                          : exp.winner === "TIE"
                            ? "Tie"
                            : `${exp.winner.replace("_", " ")} (+${exp.liftPct}%)`}
                      </Badge>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => deleteExpMut.mutate(exp.id)}
                          className="text-slate-400 hover:text-red-500"
                          title="Delete experiment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-900/50 p-2">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        A: {exp.variantA?.headline ?? "Post removed"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Reach {exp.variantA?.reach ?? 0} · ER {exp.variantA?.engagementRatePct ?? 0}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-900/50 p-2">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        B: {exp.variantB?.headline ?? "Post removed"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Reach {exp.variantB?.reach ?? 0} · ER {exp.variantB?.engagementRatePct ?? 0}%
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-3 text-xs text-slate-500">
              Pair any two published posts above to run a statistically scored A/B test on hooks, formats, or posting times.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {bench?.insights.length ? (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20 p-3 space-y-1 text-xs text-indigo-900 dark:text-indigo-200">
              {bench.insights.map((ins, i) => (
                <div key={i}>• {ins}</div>
              ))}
            </div>
          ) : null}

          {canManage && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/50 dark:bg-slate-900/30">
              <Input placeholder="Rival name" value={rivalName} onChange={(e) => setRivalName(e.target.value)} />
              <Input placeholder="@handle" value={rivalHandle} onChange={(e) => setRivalHandle(e.target.value)} />
              <select
                value={rivalPlatform}
                onChange={(e) => setRivalPlatform(e.target.value as "INSTAGRAM" | "FACEBOOK")}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-xs"
              >
                <option value="INSTAGRAM">Instagram</option>
                <option value="FACEBOOK">Facebook</option>
              </select>
              <Input
                type="number"
                placeholder="Posts/wk"
                value={rivalCadence}
                onChange={(e) => setRivalCadence(e.target.value)}
              />
              <Input
                type="number"
                step="0.1"
                placeholder="Avg ER %"
                value={rivalEr}
                onChange={(e) => setRivalEr(e.target.value)}
              />
              <Button size="sm" variant="brand" onClick={addRival} disabled={!rivalName.trim() || saveRivalsMut.isPending}>
                <Plus className="w-3.5 h-3.5 mr-1" /> Add Rival
              </Button>
            </div>
          )}

          {bench?.competitors.length ? (
            <div className="space-y-1.5">
              {bench.competitors.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</span>{" "}
                    <span className="text-slate-500">{c.handle}</span>
                    <Badge color={c.platform === "INSTAGRAM" ? "pink" : "blue"} className="ml-2">
                      {c.platform}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300">
                    <span>{c.postsPerWeek}/wk</span>
                    <span className="font-semibold">{c.avgEngagementRatePct}% ER</span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => removeRival(c.id)}
                        className="text-slate-400 hover:text-red-500"
                        title="Remove rival"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </Card>
  );
}
