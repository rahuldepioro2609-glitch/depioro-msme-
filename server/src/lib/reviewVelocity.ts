import { escapeCsvCell } from "./workspaceAudit.js";

/**
 * Phase 68: Competitor Review Benchmarking & Review Velocity Analytics
 *
 * Pure, deterministic analytics engine that computes rolling review velocity,
 * 6-month trend series, goal progress, closed-form 5-star target projections,
 * response-time SLA speed, and Bayesian competitor review benchmarking.
 */

export interface VelocityReviewInput {
  rating: number;
  replyStatus: string;
  reviewedAt?: Date | string | null;
  createdAt: Date | string;
  repliedAt?: Date | string | null;
  source?: string;
}

export interface ReviewVelocityGoal {
  monthlyTarget: number;
  targetRating: number;
}

export const DEFAULT_VELOCITY_GOAL: ReviewVelocityGoal = {
  monthlyTarget: 10,
  targetRating: 4.5,
};

export function normalizeVelocityGoal(raw: unknown): ReviewVelocityGoal {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawTarget = Number(src.monthlyTarget);
  const monthlyTarget =
    Number.isFinite(rawTarget) && rawTarget >= 1
      ? Math.min(500, Math.round(rawTarget))
      : DEFAULT_VELOCITY_GOAL.monthlyTarget;

  const rawRating = Number(src.targetRating);
  const targetRating =
    Number.isFinite(rawRating) && rawRating >= 3.0 && rawRating <= 5.0
      ? Math.round(rawRating * 10) / 10
      : DEFAULT_VELOCITY_GOAL.targetRating;

  return { monthlyTarget, targetRating };
}

export interface MonthlyVelocityBucket {
  month: string; // YYYY-MM
  label: string; // e.g. "Oct"
  count: number;
  avgRating: number | null;
  positiveCount: number;
  negativeCount: number;
}

export type VelocityMomentum = "ACCELERATING" | "STEADY" | "SLOWING" | "STALLED";

export interface ReviewVelocityReport {
  totalReviews: number;
  currentAvgRating: number | null;
  last7d: number;
  last30d: number;
  prev30d: number;
  last90d: number;
  velocityPerWeek: number;
  velocityPerMonth: number;
  momGrowthPct: number | null;
  momentum: VelocityMomentum;
  avgResponseHours: number | null;
  goal: ReviewVelocityGoal;
  goalProgressPct: number;
  fiveStarNeededForTargetRating: number | null;
  monthlySeries: MonthlyVelocityBucket[];
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function computeFiveStarNeeded(
  currentCount: number,
  currentRatingSum: number,
  targetRating: number,
): number | null {
  if (targetRating < 1 || targetRating > 5) return null;
  if (currentCount === 0) return targetRating <= 5 ? 1 : null;
  const currentAvg = currentRatingSum / currentCount;
  if (currentAvg >= targetRating - 1e-9) return 0;
  if (targetRating >= 5) return null; // mathematically unreachable if any review < 5
  const needed = Math.ceil((targetRating * currentCount - currentRatingSum) / (5 - targetRating));
  return Math.max(0, needed);
}

export function computeReviewVelocity(
  reviews: VelocityReviewInput[],
  rawGoal?: Partial<ReviewVelocityGoal> | null,
  now = new Date(),
): ReviewVelocityReport {
  const goal = normalizeVelocityGoal(rawGoal);
  const nowMs = now.getTime();
  const ms7d = nowMs - 7 * 86_400_000;
  const ms30d = nowMs - 30 * 86_400_000;
  const ms60d = nowMs - 60 * 86_400_000;
  const ms90d = nowMs - 90 * 86_400_000;

  let last7d = 0;
  let last30d = 0;
  let prev30d = 0;
  let last90d = 0;
  let ratingSum = 0;
  let responseHoursSum = 0;
  let responseHoursCount = 0;

  // Build 6-month UTC buckets ending at current month
  const buckets = new Map<
    string,
    { label: string; count: number; ratingSum: number; positiveCount: number; negativeCount: number }
  >();
  const bucketKeys: string[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    bucketKeys.push(key);
    buckets.set(key, {
      label: MONTH_SHORT[d.getUTCMonth()],
      count: 0,
      ratingSum: 0,
      positiveCount: 0,
      negativeCount: 0,
    });
  }

  for (const r of reviews) {
    const stars = Math.max(1, Math.min(5, Math.round(r.rating || 3)));
    ratingSum += stars;

    const dt = r.reviewedAt ? new Date(r.reviewedAt) : new Date(r.createdAt);
    const ts = dt.getTime();
    if (!Number.isNaN(ts)) {
      if (ts >= ms7d && ts <= nowMs + 86_400_000) last7d++;
      if (ts >= ms30d && ts <= nowMs + 86_400_000) last30d++;
      else if (ts >= ms60d && ts < ms30d) prev30d++;
      if (ts >= ms90d && ts <= nowMs + 86_400_000) last90d++;

      const mKey = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
      const bucket = buckets.get(mKey);
      if (bucket) {
        bucket.count++;
        bucket.ratingSum += stars;
        if (stars >= 4) bucket.positiveCount++;
        else if (stars <= 2) bucket.negativeCount++;
      }
    }

    if (r.replyStatus === "REPLIED" && r.repliedAt && !Number.isNaN(ts)) {
      const repliedTs = new Date(r.repliedAt).getTime();
      if (!Number.isNaN(repliedTs) && repliedTs >= ts) {
        const hrs = (repliedTs - ts) / 3_600_000;
        if (hrs <= 24 * 365) {
          responseHoursSum += hrs;
          responseHoursCount++;
        }
      }
    }
  }

  const totalReviews = reviews.length;
  const currentAvgRating = totalReviews > 0 ? Math.round((ratingSum / totalReviews) * 100) / 100 : null;
  const velocityPerWeek = Math.round((last30d / (30 / 7)) * 10) / 10;
  const velocityPerMonth = last30d;

  let momGrowthPct: number | null = null;
  if (last30d > 0 && prev30d === 0) momGrowthPct = 100;
  else if (prev30d > 0) momGrowthPct = Math.round(((last30d - prev30d) / prev30d) * 100);

  let momentum: VelocityMomentum;
  if (last30d === 0) momentum = "STALLED";
  else if (momGrowthPct != null && momGrowthPct >= 15) momentum = "ACCELERATING";
  else if (momGrowthPct != null && momGrowthPct <= -15) momentum = "SLOWING";
  else momentum = "STEADY";

  const avgResponseHours =
    responseHoursCount > 0 ? Math.round((responseHoursSum / responseHoursCount) * 10) / 10 : null;

  const goalProgressPct = Math.min(100, Math.round((last30d / goal.monthlyTarget) * 100));
  const fiveStarNeededForTargetRating = computeFiveStarNeeded(totalReviews, ratingSum, goal.targetRating);

  const monthlySeries: MonthlyVelocityBucket[] = bucketKeys.map((month) => {
    const b = buckets.get(month)!;
    return {
      month,
      label: b.label,
      count: b.count,
      avgRating: b.count > 0 ? Math.round((b.ratingSum / b.count) * 10) / 10 : null,
      positiveCount: b.positiveCount,
      negativeCount: b.negativeCount,
    };
  });

  return {
    totalReviews,
    currentAvgRating,
    last7d,
    last30d,
    prev30d,
    last90d,
    velocityPerWeek,
    velocityPerMonth,
    momGrowthPct,
    momentum,
    avgResponseHours,
    goal,
    goalProgressPct,
    fiveStarNeededForTargetRating,
    monthlySeries,
  };
}

export interface BenchmarkEntityInput {
  name: string;
  rating: number | null;
  reviewCount: number;
  distanceKm?: number | null;
  mapsUrl?: string | null;
}

export interface CompetitorReviewBenchmarkRow {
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

export interface CompetitorReviewBenchmarkReport {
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
  leaderboard: CompetitorReviewBenchmarkRow[];
  insights: string[];
}

function bayesianWeightedRating(rating: number | null, count: number, priorMean = 4.2, priorWeight = 10): number {
  if (rating == null || count <= 0) return 0;
  const score = (count * rating + priorWeight * priorMean) / (count + priorWeight);
  return Math.round(score * 100) / 100;
}

export function benchmarkReviewsAgainstCompetitors(
  you: BenchmarkEntityInput,
  competitors: BenchmarkEntityInput[],
  velocityPerMonth: number,
): CompetitorReviewBenchmarkReport {
  const validCompetitors = competitors.filter((c) => c.name && c.name.trim().length > 0);
  const all = [
    { ...you, isYou: true },
    ...validCompetitors.map((c) => ({ ...c, isYou: false })),
  ];

  // Bayesian leaderboard sort (balances star rating & review volume)
  const ranked = all
    .map((e) => ({
      name: e.name,
      isYou: e.isYou,
      rating: e.rating != null ? Math.round(e.rating * 10) / 10 : null,
      reviewCount: Math.max(0, Math.round(e.reviewCount || 0)),
      bayesianScore: bayesianWeightedRating(e.rating, e.reviewCount),
      distanceKm: e.distanceKm ?? null,
      mapsUrl: e.mapsUrl ?? null,
    }))
    .sort((a, b) => b.bayesianScore - a.bayesianScore || b.reviewCount - a.reviewCount || a.name.localeCompare(b.name));

  const yourRating = you.rating != null ? Math.round(you.rating * 10) / 10 : null;
  const yourReviews = Math.max(0, Math.round(you.reviewCount || 0));

  const leaderboard: CompetitorReviewBenchmarkRow[] = ranked.map((e, idx) => ({
    rank: idx + 1,
    ...e,
    ratingGapVsYou:
      e.isYou || e.rating == null || yourRating == null
        ? null
        : Math.round((e.rating - yourRating) * 10) / 10,
    reviewGapVsYou: e.isYou ? 0 : e.reviewCount - yourReviews,
  }));

  const yourRatingRank =
    1 + validCompetitors.filter((c) => (c.rating ?? 0) > (yourRating ?? 0)).length;
  const yourVolumeRank =
    1 + validCompetitors.filter((c) => (c.reviewCount ?? 0) > yourReviews).length;

  const ratedComps = validCompetitors.filter((c) => c.rating != null);
  const marketAvgRating =
    ratedComps.length > 0
      ? Math.round((ratedComps.reduce((s, c) => s + (c.rating ?? 0), 0) / ratedComps.length) * 10) / 10
      : null;
  const marketAvgReviews =
    validCompetitors.length > 0
      ? Math.round(validCompetitors.reduce((s, c) => s + (c.reviewCount || 0), 0) / validCompetitors.length)
      : 0;

  const leaderByVolume = [...validCompetitors].sort((a, b) => b.reviewCount - a.reviewCount)[0] ?? null;
  const leaderName = leaderByVolume?.name ?? null;
  const leaderRating = leaderByVolume?.rating != null ? Math.round(leaderByVolume.rating * 10) / 10 : null;
  const leaderReviews = leaderByVolume?.reviewCount ?? 0;

  const reviewsToBeatMarketAvg = Math.max(0, marketAvgReviews + 1 - yourReviews);
  const reviewsToBeatLeader = leaderByVolume ? Math.max(0, leaderReviews + 1 - yourReviews) : 0;

  const safeVelocity = Math.max(0, velocityPerMonth);
  const monthsToOvertakeMarketAvg =
    reviewsToBeatMarketAvg === 0
      ? 0
      : safeVelocity > 0
        ? Math.ceil(reviewsToBeatMarketAvg / safeVelocity)
        : null;
  const monthsToOvertakeLeader =
    reviewsToBeatLeader === 0
      ? 0
      : safeVelocity > 0
        ? Math.ceil(reviewsToBeatLeader / safeVelocity)
        : null;

  const recommendedMonthlyPace =
    reviewsToBeatMarketAvg > 0
      ? Math.max(5, Math.ceil(reviewsToBeatMarketAvg / 3))
      : reviewsToBeatLeader > 0
        ? Math.max(8, Math.ceil(reviewsToBeatLeader / 6))
        : 10;

  const insights: string[] = [];
  if (validCompetitors.length === 0) {
    insights.push("Run a Competitor Analysis to benchmark your star rating and review volume against nearby rivals.");
  } else {
    if (reviewsToBeatMarketAvg > 0) {
      insights.push(
        `You need ${reviewsToBeatMarketAvg} more reviews to beat the local average (${marketAvgReviews} reviews).`,
      );
    } else {
      insights.push(`You already lead the local market average of ${marketAvgReviews} reviews — keep your pace steady.`);
    }

    if (leaderName && reviewsToBeatLeader > 0) {
      const eta =
        monthsToOvertakeLeader != null
          ? `~${monthsToOvertakeLeader} ${monthsToOvertakeLeader === 1 ? "month" : "months"} at your current ${safeVelocity}/mo pace`
          : `set a ${recommendedMonthlyPace}/mo goal to close the gap`;
      insights.push(`${leaderName} leads with ${leaderReviews} reviews (${reviewsToBeatLeader} ahead — ${eta}).`);
    }

    if (yourRating != null && marketAvgRating != null) {
      const diff = Math.round((yourRating - marketAvgRating) * 10) / 10;
      if (diff >= 0.2) {
        insights.push(`Your ${yourRating.toFixed(1)}★ rating outperforms nearby competitors by +${diff.toFixed(1)}★.`);
      } else if (diff <= -0.2) {
        insights.push(
          `Your ${yourRating.toFixed(1)}★ rating trails the local average (${marketAvgRating.toFixed(1)}★) by ${Math.abs(diff).toFixed(1)}★.`,
        );
      }
    }
  }

  return {
    yourRatingRank,
    yourVolumeRank,
    totalEntities: all.length,
    marketAvgRating,
    marketAvgReviews,
    leaderName,
    leaderRating,
    leaderReviews,
    reviewsToBeatMarketAvg,
    reviewsToBeatLeader,
    monthsToOvertakeMarketAvg,
    monthsToOvertakeLeader,
    recommendedMonthlyPace,
    leaderboard,
    insights,
  };
}

export function formatReviewBenchmarkCsv(report: CompetitorReviewBenchmarkReport): string {
  const headers = [
    "Rank",
    "Business",
    "Is You",
    "Rating",
    "Review Count",
    "Bayesian Score",
    "Rating Gap vs You",
    "Review Gap vs You",
    "Distance (km)",
  ];
  const lines = [headers.join(",")];
  for (const row of report.leaderboard) {
    lines.push(
      [
        row.rank,
        row.name,
        row.isYou ? "YES" : "NO",
        row.rating ?? "",
        row.reviewCount,
        row.bayesianScore,
        row.ratingGapVsYou ?? "",
        row.reviewGapVsYou,
        row.distanceKm ?? "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}
