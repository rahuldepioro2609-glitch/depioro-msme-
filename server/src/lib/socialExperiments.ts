/**
 * Phase 88: Social Competitor Benchmarking, Hashtag Performance Attribution & Post A/B Experiment Tracker
 * Zero-dependency analytics engine for hashtag ROI lift, local rival cadence/engagement benchmarking,
 * and two-proportion z-score A/B experiment evaluation.
 */

import crypto from "node:crypto";
import type { SocialChannel } from "../providers/social.js";
import { extractPostMetrics } from "./socialAnalytics.js";

export const SOCIAL_BENCHMARK_RULE_TYPE = "SOCIAL_BENCHMARK_EXPERIMENTS";

export type AbTestDimension = "HOOK" | "FORMAT" | "TIME_SLOT" | "HASHTAGS" | "CTA";
export type AbConfidence = "INSUFFICIENT_DATA" | "DIRECTIONAL" | "HIGH_CONFIDENCE";
export type AbWinner = "VARIANT_A" | "VARIANT_B" | "TIE" | "PENDING";

export interface SocialCompetitorEntry {
  id: string;
  name: string;
  handle: string;
  platform: SocialChannel;
  followers: number;
  postsPerWeek: number;
  avgEngagementRatePct: number;
  notes: string;
}

export interface SocialAbExperimentRecord {
  id: string;
  name: string;
  dimension: AbTestDimension;
  variantAPostId: string;
  variantBPostId: string;
  createdAt: string;
}

export interface SocialBenchmarkStore {
  competitors: SocialCompetitorEntry[];
  experiments: SocialAbExperimentRecord[];
}

export interface BenchmarkPostInput {
  id: string;
  headline: string;
  hashtags: string[];
  channels: string[];
  status: string;
  publishedAt: Date | null;
  createdAt: Date;
  results: unknown;
}

export interface HashtagAttributionRow {
  tag: string;
  postsCount: number;
  totalReach: number;
  avgReach: number;
  totalEngagements: number;
  engagementRatePct: number;
  liftVsBaselinePct: number;
}

export interface HashtagAttributionReport {
  baselineEngagementRatePct: number;
  trackedHashtags: number;
  rows: HashtagAttributionRow[];
}

export interface EvaluatedAbVariant {
  postId: string;
  headline: string;
  reach: number;
  engagements: number;
  engagementRatePct: number;
}

export interface EvaluatedAbExperiment {
  id: string;
  name: string;
  dimension: AbTestDimension;
  createdAt: string;
  variantA: EvaluatedAbVariant | null;
  variantB: EvaluatedAbVariant | null;
  winner: AbWinner;
  liftPct: number;
  zScore: number;
  confidence: AbConfidence;
}

export interface CompetitorBenchmarkSummary {
  workspacePostsPerWeek: number;
  workspaceEngagementRatePct: number;
  rivalAvgPostsPerWeek: number;
  rivalAvgEngagementRatePct: number;
  cadenceDeltaPerWeek: number;
  engagementDeltaPct: number;
  engagementRank: number;
  totalRanked: number;
  competitors: SocialCompetitorEntry[];
  insights: string[];
}

function getPostTotals(results: unknown): { reach: number; engagements: number } {
  const metrics = extractPostMetrics(results);
  let reach = 0;
  let engagements = 0;
  for (const m of Object.values(metrics)) {
    if (!m) continue;
    reach += m.reach;
    engagements += m.likes + m.comments + m.shares + m.saves;
  }
  return { reach, engagements };
}

export function normalizeBenchmarkStore(raw: unknown): SocialBenchmarkStore {
  if (!raw || typeof raw !== "object") return { competitors: [], experiments: [] };
  const obj = raw as Record<string, unknown>;

  const competitors: SocialCompetitorEntry[] = Array.isArray(obj.competitors)
    ? obj.competitors
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
        .map((c) => {
          const name = typeof c.name === "string" ? c.name.trim().slice(0, 60) : "";
          const rawHandle = typeof c.handle === "string" ? c.handle.trim().replace(/^@+/, "").slice(0, 40) : "";
          const platform: SocialChannel = c.platform === "FACEBOOK" ? "FACEBOOK" : "INSTAGRAM";
          const followers = Math.max(0, Math.min(10_000_000, Math.round(Number(c.followers ?? 0) || 0)));
          const postsPerWeek = Math.max(0, Math.min(70, Math.round((Number(c.postsPerWeek ?? 0) || 0) * 10) / 10));
          const avgEngagementRatePct = Math.max(
            0,
            Math.min(100, Math.round((Number(c.avgEngagementRatePct ?? 0) || 0) * 10) / 10),
          );
          const notes = typeof c.notes === "string" ? c.notes.trim().slice(0, 140) : "";
          const id =
            typeof c.id === "string" && c.id.trim()
              ? c.id.trim().slice(0, 40)
              : crypto.randomBytes(6).toString("hex");
          return name || rawHandle
            ? {
                id,
                name: name || rawHandle,
                handle: rawHandle ? `@${rawHandle}` : "",
                platform,
                followers,
                postsPerWeek,
                avgEngagementRatePct,
                notes,
              }
            : null;
        })
        .filter((c): c is SocialCompetitorEntry => Boolean(c))
        .slice(0, 10)
    : [];

  const validDims = new Set<AbTestDimension>(["HOOK", "FORMAT", "TIME_SLOT", "HASHTAGS", "CTA"]);
  const experiments: SocialAbExperimentRecord[] = Array.isArray(obj.experiments)
    ? obj.experiments
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
        .map((e) => {
          const name = typeof e.name === "string" ? e.name.trim().slice(0, 80) : "";
          const variantAPostId = typeof e.variantAPostId === "string" ? e.variantAPostId.trim() : "";
          const variantBPostId = typeof e.variantBPostId === "string" ? e.variantBPostId.trim() : "";
          const dimension = validDims.has(e.dimension as AbTestDimension)
            ? (e.dimension as AbTestDimension)
            : "HOOK";
          const id =
            typeof e.id === "string" && e.id.trim()
              ? e.id.trim().slice(0, 40)
              : crypto.randomBytes(6).toString("hex");
          const createdAt =
            typeof e.createdAt === "string" && !Number.isNaN(Date.parse(e.createdAt))
              ? e.createdAt
              : new Date().toISOString();
          return name && variantAPostId && variantBPostId && variantAPostId !== variantBPostId
            ? { id, name, dimension, variantAPostId, variantBPostId, createdAt }
            : null;
        })
        .filter((e): e is SocialAbExperimentRecord => Boolean(e))
        .slice(0, 20)
    : [];

  return { competitors, experiments };
}

/** Aggregates per-hashtag reach, engagement rate, and lift vs workspace baseline. */
export function computeHashtagAttribution(posts: BenchmarkPostInput[]): HashtagAttributionReport {
  let baseReach = 0;
  let baseEng = 0;
  const tagMap = new Map<string, { posts: number; reach: number; engagements: number }>();

  for (const p of posts) {
    if (p.status !== "PUBLISHED") continue;
    const { reach, engagements } = getPostTotals(p.results);
    baseReach += reach;
    baseEng += engagements;

    const uniqueTags = Array.from(
      new Set(
        (p.hashtags ?? [])
          .map((t) => t.trim().toLowerCase().replace(/^#+/, ""))
          .filter((t) => t.length >= 2 && t.length <= 40),
      ),
    );
    for (const clean of uniqueTags) {
      const tag = `#${clean}`;
      const cur = tagMap.get(tag) ?? { posts: 0, reach: 0, engagements: 0 };
      cur.posts += 1;
      cur.reach += reach;
      cur.engagements += engagements;
      tagMap.set(tag, cur);
    }
  }

  const baselineEngagementRatePct =
    baseReach > 0 ? Math.round((baseEng / baseReach) * 1000) / 10 : 0;

  const rows: HashtagAttributionRow[] = Array.from(tagMap.entries())
    .map(([tag, agg]) => {
      const avgReach = Math.round(agg.reach / agg.posts);
      const engagementRatePct =
        agg.reach > 0 ? Math.round((agg.engagements / agg.reach) * 1000) / 10 : 0;
      const liftVsBaselinePct =
        baselineEngagementRatePct > 0
          ? Math.round(((engagementRatePct - baselineEngagementRatePct) / baselineEngagementRatePct) * 1000) / 10
          : 0;
      return {
        tag,
        postsCount: agg.posts,
        totalReach: agg.reach,
        avgReach,
        totalEngagements: agg.engagements,
        engagementRatePct,
        liftVsBaselinePct,
      };
    })
    .sort((a, b) => b.engagementRatePct - a.engagementRatePct || b.totalReach - a.totalReach);

  return {
    baselineEngagementRatePct,
    trackedHashtags: rows.length,
    rows,
  };
}

/** Evaluates a two-variant social A/B experiment using two-proportion z-score confidence. */
export function evaluateAbExperiment(
  exp: SocialAbExperimentRecord,
  postMap: Map<string, BenchmarkPostInput>,
): EvaluatedAbExperiment {
  const postA = postMap.get(exp.variantAPostId);
  const postB = postMap.get(exp.variantBPostId);

  const toVariant = (p?: BenchmarkPostInput): EvaluatedAbVariant | null => {
    if (!p) return null;
    const { reach, engagements } = getPostTotals(p.results);
    const engagementRatePct = reach > 0 ? Math.round((engagements / reach) * 1000) / 10 : 0;
    return {
      postId: p.id,
      headline: p.headline,
      reach,
      engagements,
      engagementRatePct,
    };
  };

  const variantA = toVariant(postA);
  const variantB = toVariant(postB);

  if (!variantA || !variantB || (variantA.reach === 0 && variantB.reach === 0)) {
    return {
      id: exp.id,
      name: exp.name,
      dimension: exp.dimension,
      createdAt: exp.createdAt,
      variantA,
      variantB,
      winner: "PENDING",
      liftPct: 0,
      zScore: 0,
      confidence: "INSUFFICIENT_DATA",
    };
  }

  const n1 = Math.max(1, variantA.reach);
  const n2 = Math.max(1, variantB.reach);
  const p1 = Math.min(1, variantA.engagements / n1);
  const p2 = Math.min(1, variantB.engagements / n2);
  const pooled = (variantA.engagements + variantB.engagements) / (n1 + n2);
  const se = Math.sqrt(Math.max(1e-9, pooled * (1 - pooled) * (1 / n1 + 1 / n2)));
  const zScore = Math.round((Math.abs(p1 - p2) / se) * 100) / 100;

  let confidence: AbConfidence = "INSUFFICIENT_DATA";
  if (variantA.reach >= 100 && variantB.reach >= 100) {
    confidence = zScore >= 1.96 ? "HIGH_CONFIDENCE" : zScore >= 1.0 ? "DIRECTIONAL" : "INSUFFICIENT_DATA";
  }

  let winner: AbWinner = "TIE";
  let liftPct = 0;
  if (variantA.engagementRatePct > variantB.engagementRatePct) {
    winner = "VARIANT_A";
    liftPct =
      variantB.engagementRatePct > 0
        ? Math.round(((variantA.engagementRatePct - variantB.engagementRatePct) / variantB.engagementRatePct) * 1000) / 10
        : 100;
  } else if (variantB.engagementRatePct > variantA.engagementRatePct) {
    winner = "VARIANT_B";
    liftPct =
      variantA.engagementRatePct > 0
        ? Math.round(((variantB.engagementRatePct - variantA.engagementRatePct) / variantA.engagementRatePct) * 1000) / 10
        : 100;
  }

  return {
    id: exp.id,
    name: exp.name,
    dimension: exp.dimension,
    createdAt: exp.createdAt,
    variantA,
    variantB,
    winner,
    liftPct,
    zScore,
    confidence,
  };
}

/** Benchmarks workspace social cadence and engagement rate against tracked local competitors. */
export function evaluateSocialCompetitorBenchmark(params: {
  posts: BenchmarkPostInput[];
  competitors: SocialCompetitorEntry[];
  now?: Date;
}): CompetitorBenchmarkSummary {
  const now = params.now ?? new Date();
  const thirtyDaysAgo = now.getTime() - 30 * 86_400_000;

  let recentCount = 0;
  let totalReach = 0;
  let totalEng = 0;
  for (const p of params.posts) {
    if (p.status !== "PUBLISHED") continue;
    const ts = (p.publishedAt ?? p.createdAt).getTime();
    if (ts >= thirtyDaysAgo) recentCount++;
    const { reach, engagements } = getPostTotals(p.results);
    totalReach += reach;
    totalEng += engagements;
  }

  const workspacePostsPerWeek = Math.round((recentCount / 4.2857) * 10) / 10;
  const workspaceEngagementRatePct =
    totalReach > 0 ? Math.round((totalEng / totalReach) * 1000) / 10 : 0;

  const rivals = params.competitors;
  const rivalAvgPostsPerWeek = rivals.length
    ? Math.round((rivals.reduce((s, r) => s + r.postsPerWeek, 0) / rivals.length) * 10) / 10
    : 0;
  const rivalAvgEngagementRatePct = rivals.length
    ? Math.round((rivals.reduce((s, r) => s + r.avgEngagementRatePct, 0) / rivals.length) * 10) / 10
    : 0;

  const cadenceDeltaPerWeek = Math.round((workspacePostsPerWeek - rivalAvgPostsPerWeek) * 10) / 10;
  const engagementDeltaPct = Math.round((workspaceEngagementRatePct - rivalAvgEngagementRatePct) * 10) / 10;

  const higherRivals = rivals.filter((r) => r.avgEngagementRatePct > workspaceEngagementRatePct).length;
  const engagementRank = higherRivals + 1;
  const totalRanked = rivals.length + 1;

  const insights: string[] = [];
  if (!rivals.length) {
    insights.push("Add 2–3 nearby Instagram or Facebook rivals to benchmark your posting cadence and engagement rate.");
  } else {
    if (cadenceDeltaPerWeek < 0) {
      insights.push(
        `You publish ${Math.abs(cadenceDeltaPerWeek)} fewer posts/week than local rivals (${workspacePostsPerWeek} vs ${rivalAvgPostsPerWeek}/wk) — enable Evergreen Recycling to close the gap.`,
      );
    } else {
      insights.push(
        `Your posting cadence (${workspacePostsPerWeek}/wk) beats the local rival average (${rivalAvgPostsPerWeek}/wk).`,
      );
    }
    if (engagementDeltaPct >= 0) {
      insights.push(
        `Engagement rate (${workspaceEngagementRatePct}%) ranks #${engagementRank} of ${totalRanked}, outperforming rivals by +${engagementDeltaPct} pts.`,
      );
    } else {
      insights.push(
        `Engagement rate (${workspaceEngagementRatePct}%) trails rivals by ${Math.abs(engagementDeltaPct)} pts — run Hook & Format A/B tests to lift engagement.`,
      );
    }
  }

  return {
    workspacePostsPerWeek,
    workspaceEngagementRatePct,
    rivalAvgPostsPerWeek,
    rivalAvgEngagementRatePct,
    cadenceDeltaPerWeek,
    engagementDeltaPct,
    engagementRank,
    totalRanked,
    competitors: rivals,
    insights,
  };
}

function csvCell(v: string | number): string {
  const s = String(v ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** OWASP formula-safe RFC-4180 CSV export for hashtag attribution. */
export function formatHashtagAttributionCsv(report: HashtagAttributionReport): string {
  const header = [
    "Hashtag",
    "Posts Used",
    "Total Reach",
    "Avg Reach",
    "Total Engagements",
    "Engagement Rate (%)",
    "Lift vs Baseline (%)",
  ]
    .map(csvCell)
    .join(",");

  const lines = report.rows.map((r) =>
    [
      r.tag,
      r.postsCount,
      r.totalReach,
      r.avgReach,
      r.totalEngagements,
      r.engagementRatePct,
      r.liftVsBaselinePct,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header, ...lines].join("\n");
}
