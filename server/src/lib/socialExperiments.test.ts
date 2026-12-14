import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeHashtagAttribution,
  evaluateAbExperiment,
  evaluateSocialCompetitorBenchmark,
  formatHashtagAttributionCsv,
  normalizeBenchmarkStore,
  type BenchmarkPostInput,
} from "./socialExperiments.js";

const now = new Date("2026-12-15T10:00:00Z");

const samplePosts: BenchmarkPostInput[] = [
  {
    id: "p1",
    headline: "Winter Silk Saree Launch",
    hashtags: ["#IndoreFashion", "#SilkSaree", "indorefashion"],
    channels: ["INSTAGRAM"],
    status: "PUBLISHED",
    publishedAt: new Date("2026-12-10T10:00:00Z"),
    createdAt: new Date("2026-12-10T10:00:00Z"),
    results: {
      _metrics: {
        INSTAGRAM: { reach: 1000, impressions: 1200, likes: 70, comments: 15, shares: 10, saves: 5 },
      },
    },
  },
  {
    id: "p2",
    headline: "Cotton Kurta Offer",
    hashtags: ["#IndoreFashion", "#CottonKurta"],
    channels: ["INSTAGRAM"],
    status: "PUBLISHED",
    publishedAt: new Date("2026-12-05T10:00:00Z"),
    createdAt: new Date("2026-12-05T10:00:00Z"),
    results: {
      _metrics: {
        INSTAGRAM: { reach: 1000, impressions: 1100, likes: 20, comments: 5, shares: 3, saves: 2 },
      },
    },
  },
];

describe("socialExperiments (Phase 88)", () => {
  it("computes hashtag attribution, deduplicates case-insensitively, and computes lift vs baseline", () => {
    const report = computeHashtagAttribution(samplePosts);
    // Baseline: (100 + 30) / 2000 = 6.5%
    assert.equal(report.baselineEngagementRatePct, 6.5);
    assert.equal(report.trackedHashtags, 3);
    assert.equal(report.rows[0].tag, "#silksaree");
    assert.equal(report.rows[0].engagementRatePct, 10);
    assert.ok(report.rows[0].liftVsBaselinePct > 50);

    const indore = report.rows.find((r) => r.tag === "#indorefashion");
    assert.equal(indore?.postsCount, 2);
    assert.equal(indore?.avgReach, 1000);
  });

  it("evaluates A/B experiments with two-proportion z-score and high-confidence winner", () => {
    const postMap = new Map(samplePosts.map((p) => [p.id, p]));
    const result = evaluateAbExperiment(
      {
        id: "exp1",
        name: "Silk vs Cotton Hook",
        dimension: "HOOK",
        variantAPostId: "p1",
        variantBPostId: "p2",
        createdAt: now.toISOString(),
      },
      postMap,
    );

    assert.equal(result.winner, "VARIANT_A");
    assert.equal(result.confidence, "HIGH_CONFIDENCE");
    assert.ok(result.zScore >= 1.96);
    assert.ok(result.liftPct > 200);
  });

  it("benchmarks workspace cadence & engagement against tracked local rivals", () => {
    const store = normalizeBenchmarkStore({
      competitors: [
        { name: "Rival Boutique", handle: "rivalboutique", platform: "INSTAGRAM", followers: 4200, postsPerWeek: 4, avgEngagementRatePct: 4.5 },
        { name: "City Trends", handle: "@citytrends", platform: "FACEBOOK", followers: 8100, postsPerWeek: 5, avgEngagementRatePct: 8.2 },
      ],
      experiments: [],
    });

    const summary = evaluateSocialCompetitorBenchmark({
      posts: samplePosts,
      competitors: store.competitors,
      now,
    });

    assert.equal(summary.workspaceEngagementRatePct, 6.5);
    assert.equal(summary.engagementRank, 2);
    assert.equal(summary.totalRanked, 3);
    assert.ok(summary.cadenceDeltaPerWeek < 0);
    assert.ok(summary.insights.length >= 2);
  });

  it("exports OWASP formula-safe CSV for hashtag attribution", () => {
    const csv = formatHashtagAttributionCsv({
      baselineEngagementRatePct: 5,
      trackedHashtags: 1,
      rows: [
        {
          tag: "=SUM(A1:A2)",
          postsCount: 2,
          totalReach: 800,
          avgReach: 400,
          totalEngagements: 40,
          engagementRatePct: 5,
          liftVsBaselinePct: 0,
        },
      ],
    });
    assert.ok(csv.includes("\"'=SUM(A1:A2)\""));
  });
});
