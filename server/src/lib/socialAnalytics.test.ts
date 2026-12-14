import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSocialPerformanceAnalytics,
  extractPostMetrics,
  formatSocialAnalyticsCsv,
  generateMockChannelMetrics,
} from "./socialAnalytics.js";

describe("socialAnalytics", () => {
  it("extracts stored _metrics safely and generates deterministic format-scaled mock metrics", () => {
    assert.deepEqual(extractPostMetrics(null), {});

    const reelMetrics = generateMockChannelMetrics("post-1", "INSTAGRAM", "REEL", "2026-12-15T00:00:00Z");
    const reelRepeat = generateMockChannelMetrics("post-1", "INSTAGRAM", "REEL", "2026-12-15T00:00:00Z");
    assert.deepEqual(reelMetrics, reelRepeat);
    assert.ok(reelMetrics.reach >= 950);
    assert.ok(reelMetrics.impressions >= reelMetrics.reach);
    assert.ok(reelMetrics.saves > 0);

    const fbSingle = generateMockChannelMetrics("post-1", "FACEBOOK", "SINGLE_IMAGE", "2026-12-15T00:00:00Z");
    assert.equal(fbSingle.saves, 0);
  });

  it("computes period-over-period deltas, channel breakdown, and format performance accurately", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    const report = buildSocialPerformanceAnalytics({
      windowDays: 30,
      now,
      posts: [
        // Current 30d window
        {
          id: "p1",
          headline: "Diwali Reel",
          channels: ["INSTAGRAM"],
          status: "PUBLISHED",
          publishedAt: new Date("2026-12-10T06:00:00Z"),
          createdAt: new Date("2026-12-10T05:00:00Z"),
          results: {
            _format: { format: "REEL" },
            _metrics: {
              INSTAGRAM: {
                reach: 2000,
                impressions: 2400,
                likes: 120,
                comments: 20,
                shares: 30,
                saves: 30,
                syncedAt: "2026-12-14T00:00:00Z",
                provider: "meta",
              },
            },
          },
        },
        {
          id: "p2",
          headline: "Weekend Sale Carousel",
          channels: ["FACEBOOK"],
          status: "PUBLISHED",
          publishedAt: new Date("2026-12-05T06:00:00Z"),
          createdAt: new Date("2026-12-05T05:00:00Z"),
          results: {
            _format: { format: "CAROUSEL" },
            _metrics: {
              FACEBOOK: {
                reach: 1000,
                impressions: 1200,
                likes: 40,
                comments: 5,
                shares: 5,
                saves: 0,
                syncedAt: "2026-12-14T00:00:00Z",
                provider: "meta",
              },
            },
          },
        },
        // Previous 30d window (Nov 15 - Nov 1)
        {
          id: "p0",
          headline: "Old Offer",
          channels: ["INSTAGRAM"],
          status: "PUBLISHED",
          publishedAt: new Date("2026-11-05T06:00:00Z"),
          createdAt: new Date("2026-11-05T05:00:00Z"),
          results: {
            _metrics: {
              INSTAGRAM: {
                reach: 1500,
                impressions: 1800,
                likes: 80,
                comments: 10,
                shares: 5,
                saves: 5,
                syncedAt: "2026-11-10T00:00:00Z",
                provider: "meta",
              },
            },
          },
        },
      ],
    });

    assert.equal(report.totals.posts, 2);
    assert.equal(report.totals.reach, 3000);
    assert.equal(report.totals.engagements, 250);
    assert.equal(report.deltas.reachDeltaPct, 100); // 3000 vs 1500
    assert.equal(report.deltas.engagementsDeltaPct, 150); // 250 vs 100
    assert.equal(report.topPosts[0].id, "p1");
    assert.equal(report.byFormat.find((f) => f.format === "REEL")?.avgReach, 2000);
    assert.equal(report.byChannel.find((c) => c.channel === "INSTAGRAM")?.reach, 2000);
  });

  it("handles empty workspaces cleanly without NaN or divide-by-zero errors", () => {
    const report = buildSocialPerformanceAnalytics({ posts: [], windowDays: 7 });
    assert.equal(report.totals.posts, 0);
    assert.equal(report.totals.avgEngagementRatePct, 0);
    assert.equal(report.deltas.reachDeltaPct, null);
    assert.ok(report.insights.length >= 1);
  });

  it("exports OWASP formula-safe CSV neutralizing spreadsheet formula injection", () => {
    const report = buildSocialPerformanceAnalytics({
      windowDays: 30,
      now: new Date("2026-12-15T00:00:00Z"),
      posts: [
        {
          id: "p-evil",
          headline: "=HYPERLINK(\"bad\")",
          channels: ["INSTAGRAM"],
          status: "PUBLISHED",
          publishedAt: new Date("2026-12-14T00:00:00Z"),
          createdAt: new Date("2026-12-14T00:00:00Z"),
          results: {
            _metrics: {
              INSTAGRAM: {
                reach: 500,
                impressions: 600,
                likes: 25,
                comments: 3,
                shares: 2,
                saves: 5,
                syncedAt: "2026-12-14T00:00:00Z",
                provider: "mock",
              },
            },
          },
        },
      ],
    });

    const csv = formatSocialAnalyticsCsv(report);
    assert.ok(csv.includes("\"'=HYPERLINK("));
    assert.ok(csv.includes("\"500\""));
  });
});
