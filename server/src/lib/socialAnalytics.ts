/**
 * Phase 86: Social Post Performance & Engagement Analytics Engine
 * Zero-dependency aggregation of Facebook & Instagram reach, impressions, likes,
 * comments, shares, saves, format benchmarks, period-over-period deltas, and OWASP CSV export.
 */

import type { SocialChannel } from "../providers/social.js";
import { extractFormatConfig, type SocialMediaFormat } from "./socialFormats.js";

export interface ChannelPostMetrics {
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  syncedAt: string;
  provider: string;
}

export type StoredPostMetricsMap = Partial<Record<SocialChannel, ChannelPostMetrics>>;

export interface AnalyticsPostInput {
  id: string;
  headline: string;
  channels: string[];
  status: string;
  publishedAt: Date | null;
  createdAt: Date;
  results: unknown;
}

export interface RankedSocialPost {
  id: string;
  headline: string;
  format: SocialMediaFormat;
  channels: SocialChannel[];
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

export interface ChannelAnalyticsRow {
  channel: SocialChannel;
  posts: number;
  reach: number;
  engagements: number;
  engagementRatePct: number;
}

export interface FormatAnalyticsRow {
  format: SocialMediaFormat;
  posts: number;
  avgReach: number;
  avgEngagements: number;
  engagementRatePct: number;
}

export interface SocialAnalyticsReport {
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
  byChannel: ChannelAnalyticsRow[];
  byFormat: FormatAnalyticsRow[];
  topPosts: RankedSocialPost[];
  insights: string[];
}

export function extractPostMetrics(results: unknown): StoredPostMetricsMap {
  if (!results || typeof results !== "object") return {};
  const raw = (results as Record<string, unknown>)._metrics;
  if (!raw || typeof raw !== "object") return {};
  const out: StoredPostMetricsMap = {};
  for (const ch of ["FACEBOOK", "INSTAGRAM"] as SocialChannel[]) {
    const m = (raw as Record<string, unknown>)[ch];
    if (m && typeof m === "object") {
      const o = m as Record<string, unknown>;
      out[ch] = {
        reach: Math.max(0, Math.round(Number(o.reach) || 0)),
        impressions: Math.max(0, Math.round(Number(o.impressions) || 0)),
        likes: Math.max(0, Math.round(Number(o.likes) || 0)),
        comments: Math.max(0, Math.round(Number(o.comments) || 0)),
        shares: Math.max(0, Math.round(Number(o.shares) || 0)),
        saves: Math.max(0, Math.round(Number(o.saves) || 0)),
        syncedAt: typeof o.syncedAt === "string" ? o.syncedAt : new Date().toISOString(),
        provider: typeof o.provider === "string" ? o.provider : "mock",
      };
    }
  }
  return out;
}

/** Deterministic mock metrics generator scaled by post format so mock mode behaves predictably. */
export function generateMockChannelMetrics(
  seedKey: string,
  channel: SocialChannel,
  format: SocialMediaFormat,
  nowIso: string = new Date().toISOString(),
): ChannelPostMetrics {
  let hash = 0;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  const baseReach =
    format === "REEL"
      ? 950 + (hash % 1400)
      : format === "CAROUSEL"
        ? 620 + (hash % 900)
        : 380 + (hash % 620);
  const channelMult = channel === "INSTAGRAM" ? 1.15 : 0.9;
  const reach = Math.round(baseReach * channelMult);
  const impressions = Math.round(reach * (1.18 + ((hash % 25) / 100)));
  const likes = Math.max(8, Math.round(reach * (0.045 + ((hash % 40) / 1000))));
  const comments = Math.max(1, Math.round(likes * (0.12 + ((hash % 15) / 100))));
  const shares = Math.max(1, Math.round(likes * (format === "REEL" ? 0.24 : 0.14)));
  const saves = channel === "INSTAGRAM" ? Math.max(2, Math.round(likes * (format === "CAROUSEL" ? 0.3 : 0.16))) : 0;

  return {
    reach,
    impressions,
    likes,
    comments,
    shares,
    saves,
    syncedAt: nowIso,
    provider: "mock",
  };
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function sumWindowMetrics(posts: AnalyticsPostInput[]) {
  let reach = 0;
  let impressions = 0;
  let likes = 0;
  let comments = 0;
  let shares = 0;
  let saves = 0;
  let syncedPosts = 0;

  for (const p of posts) {
    const metricsMap = extractPostMetrics(p.results);
    const entries = Object.values(metricsMap).filter((m): m is ChannelPostMetrics => Boolean(m));
    if (entries.length > 0) syncedPosts++;
    for (const m of entries) {
      reach += m.reach;
      impressions += m.impressions;
      likes += m.likes;
      comments += m.comments;
      shares += m.shares;
      saves += m.saves;
    }
  }
  const engagements = likes + comments + shares + saves;
  return {
    posts: posts.length,
    syncedPosts,
    reach,
    impressions,
    likes,
    comments,
    shares,
    saves,
    engagements,
    avgEngagementRatePct: reach > 0 ? round1((engagements / reach) * 100) : 0,
  };
}

/** Builds complete period-over-period social performance analytics, breakdowns, and insights. */
export function buildSocialPerformanceAnalytics(params: {
  posts: AnalyticsPostInput[];
  windowDays?: number;
  now?: Date;
}): SocialAnalyticsReport {
  const windowDays = params.windowDays === 7 || params.windowDays === 90 ? params.windowDays : 30;
  const now = params.now ?? new Date();
  const windowMs = windowDays * 86_400_000;
  const currentStart = now.getTime() - windowMs;
  const previousStart = now.getTime() - 2 * windowMs;

  const published = params.posts.filter((p) => p.status === "PUBLISHED");
  const currentPosts: AnalyticsPostInput[] = [];
  const previousPosts: AnalyticsPostInput[] = [];

  for (const p of published) {
    const ts = (p.publishedAt ?? p.createdAt).getTime();
    if (ts >= currentStart && ts <= now.getTime()) {
      currentPosts.push(p);
    } else if (ts >= previousStart && ts < currentStart) {
      previousPosts.push(p);
    }
  }

  const totals = sumWindowMetrics(currentPosts);
  const prevTotals = sumWindowMetrics(previousPosts);

  const channelAcc: Record<SocialChannel, { posts: number; reach: number; engagements: number }> = {
    INSTAGRAM: { posts: 0, reach: 0, engagements: 0 },
    FACEBOOK: { posts: 0, reach: 0, engagements: 0 },
  };

  const formatAcc: Record<SocialMediaFormat, { posts: number; reach: number; engagements: number }> = {
    SINGLE_IMAGE: { posts: 0, reach: 0, engagements: 0 },
    CAROUSEL: { posts: 0, reach: 0, engagements: 0 },
    REEL: { posts: 0, reach: 0, engagements: 0 },
  };

  const ranked: RankedSocialPost[] = [];

  for (const p of currentPosts) {
    const fmt = extractFormatConfig(p.results).format;
    const metricsMap = extractPostMetrics(p.results);
    const validChannels = p.channels.filter(
      (c): c is SocialChannel => c === "FACEBOOK" || c === "INSTAGRAM",
    );

    let pReach = 0;
    let pImpressions = 0;
    let pLikes = 0;
    let pComments = 0;
    let pShares = 0;
    let pSaves = 0;
    let synced = false;

    for (const ch of ["INSTAGRAM", "FACEBOOK"] as SocialChannel[]) {
      const m = metricsMap[ch];
      if (m) {
        synced = true;
        const chEng = m.likes + m.comments + m.shares + m.saves;
        channelAcc[ch].posts++;
        channelAcc[ch].reach += m.reach;
        channelAcc[ch].engagements += chEng;
        pReach += m.reach;
        pImpressions += m.impressions;
        pLikes += m.likes;
        pComments += m.comments;
        pShares += m.shares;
        pSaves += m.saves;
      } else if (validChannels.includes(ch)) {
        channelAcc[ch].posts++;
      }
    }

    const pEng = pLikes + pComments + pShares + pSaves;
    formatAcc[fmt].posts++;
    formatAcc[fmt].reach += pReach;
    formatAcc[fmt].engagements += pEng;

    ranked.push({
      id: p.id,
      headline: p.headline,
      format: fmt,
      channels: validChannels,
      publishedAt: (p.publishedAt ?? p.createdAt).toISOString(),
      reach: pReach,
      impressions: pImpressions,
      likes: pLikes,
      comments: pComments,
      shares: pShares,
      saves: pSaves,
      engagements: pEng,
      engagementRatePct: pReach > 0 ? round1((pEng / pReach) * 100) : 0,
      synced,
    });
  }

  const byChannel: ChannelAnalyticsRow[] = (["INSTAGRAM", "FACEBOOK"] as SocialChannel[]).map((ch) => ({
    channel: ch,
    posts: channelAcc[ch].posts,
    reach: channelAcc[ch].reach,
    engagements: channelAcc[ch].engagements,
    engagementRatePct:
      channelAcc[ch].reach > 0 ? round1((channelAcc[ch].engagements / channelAcc[ch].reach) * 100) : 0,
  }));

  const byFormat: FormatAnalyticsRow[] = (["REEL", "CAROUSEL", "SINGLE_IMAGE"] as SocialMediaFormat[]).map((fmt) => ({
    format: fmt,
    posts: formatAcc[fmt].posts,
    avgReach: formatAcc[fmt].posts > 0 ? Math.round(formatAcc[fmt].reach / formatAcc[fmt].posts) : 0,
    avgEngagements: formatAcc[fmt].posts > 0 ? Math.round(formatAcc[fmt].engagements / formatAcc[fmt].posts) : 0,
    engagementRatePct:
      formatAcc[fmt].reach > 0 ? round1((formatAcc[fmt].engagements / formatAcc[fmt].reach) * 100) : 0,
  }));

  const topPosts = ranked
    .sort((a, b) => b.engagements - a.engagements || b.reach - a.reach)
    .slice(0, 10);

  const insights: string[] = [];
  if (totals.posts === 0) {
    insights.push(`No published social posts in the last ${windowDays} days. Schedule 3+ posts/week to build reach.`);
  } else {
    if (totals.syncedPosts < totals.posts) {
      insights.push(
        `${totals.posts - totals.syncedPosts} published post(s) have not synced insights yet — click Sync Insights to refresh reach & engagement.`,
      );
    }
    const bestFormat = [...byFormat].filter((f) => f.posts > 0).sort((a, b) => b.avgReach - a.avgReach)[0];
    if (bestFormat && bestFormat.avgReach > 0) {
      insights.push(
        `${bestFormat.format.replace("_", " ")} is your top-reach format (avg ${bestFormat.avgReach.toLocaleString("en-IN")} reach, ${bestFormat.engagementRatePct}% ER).`,
      );
    }
    if (totals.avgEngagementRatePct >= 5) {
      insights.push(`Strong engagement rate (${totals.avgEngagementRatePct}% ER) — above the 3–5% local MSME benchmark.`);
    } else if (totals.reach > 0) {
      insights.push(
        `Engagement rate is ${totals.avgEngagementRatePct}%. Add Carousels or First-Comment CTAs to boost saves and comments.`,
      );
    }
  }

  return {
    windowDays,
    totals,
    deltas: {
      postsDeltaPct: pctDelta(totals.posts, prevTotals.posts),
      reachDeltaPct: pctDelta(totals.reach, prevTotals.reach),
      engagementsDeltaPct: pctDelta(totals.engagements, prevTotals.engagements),
    },
    byChannel,
    byFormat,
    topPosts,
    insights,
  };
}

function csvSafeCell(val: unknown): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Exports top/published social post performance as an OWASP formula-safe CSV. */
export function formatSocialAnalyticsCsv(report: SocialAnalyticsReport): string {
  const header = [
    "PostHeadline",
    "Format",
    "Channels",
    "PublishedAt",
    "Reach",
    "Impressions",
    "Likes",
    "Comments",
    "Shares",
    "Saves",
    "Engagements",
    "EngagementRatePct",
  ];
  const rows = report.topPosts.map((p) =>
    [
      p.headline,
      p.format,
      p.channels.join("|"),
      p.publishedAt,
      p.reach,
      p.impressions,
      p.likes,
      p.comments,
      p.shares,
      p.saves,
      p.engagements,
      p.engagementRatePct,
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [header.join(","), ...rows].join("\n");
}
