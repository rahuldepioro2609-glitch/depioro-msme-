import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  benchmarkReviewsAgainstCompetitors,
  computeFiveStarNeeded,
  computeReviewVelocity,
  formatReviewBenchmarkCsv,
  normalizeVelocityGoal,
} from "./reviewVelocity.js";

describe("reviewVelocity", () => {
  it("normalizes velocity goals within safe bounds and computes 5-star target math", () => {
    assert.deepEqual(normalizeVelocityGoal({ monthlyTarget: 0, targetRating: 6.2 }), {
      monthlyTarget: 10,
      targetRating: 4.5,
    });
    assert.deepEqual(normalizeVelocityGoal({ monthlyTarget: 999, targetRating: 4.74 }), {
      monthlyTarget: 500,
      targetRating: 4.7,
    });

    // 10 reviews averaging 4.0 (sum 40) -> to reach 4.5: (4.5*10 - 40)/(5-4.5) = 5/0.5 = 10 five-star reviews
    assert.equal(computeFiveStarNeeded(10, 40, 4.5), 10);
    // Already above target
    assert.equal(computeFiveStarNeeded(10, 48, 4.5), 0);
    // 5.0 is unreachable once any review is < 5
    assert.equal(computeFiveStarNeeded(10, 48, 5.0), null);
  });

  it("computes rolling 7d/30d/prev30d/90d velocity, MoM momentum, response speed, and 6-month series", () => {
    const now = new Date("2026-12-14T10:00:00Z");
    const day = 86_400_000;
    const reviews = [
      // 3 reviews in last 7d (two replied within 2h and 6h)
      {
        rating: 5,
        replyStatus: "REPLIED",
        reviewedAt: new Date(now.getTime() - 2 * day),
        createdAt: new Date(now.getTime() - 2 * day),
        repliedAt: new Date(now.getTime() - 2 * day + 2 * 3_600_000),
      },
      {
        rating: 4,
        replyStatus: "REPLIED",
        reviewedAt: new Date(now.getTime() - 5 * day),
        createdAt: new Date(now.getTime() - 5 * day),
        repliedAt: new Date(now.getTime() - 5 * day + 6 * 3_600_000),
      },
      {
        rating: 5,
        replyStatus: "PENDING",
        reviewedAt: new Date(now.getTime() - 1 * day),
        createdAt: new Date(now.getTime() - 1 * day),
      },
      // 1 review in 8-30d window -> total last30d = 4
      {
        rating: 3,
        replyStatus: "PENDING",
        reviewedAt: new Date(now.getTime() - 18 * day),
        createdAt: new Date(now.getTime() - 18 * day),
      },
      // 2 reviews in prev30d (31-60d) -> MoM = (4-2)/2 = +100% ACCELERATING
      {
        rating: 5,
        replyStatus: "REPLIED",
        reviewedAt: new Date(now.getTime() - 40 * day),
        createdAt: new Date(now.getTime() - 40 * day),
      },
      {
        rating: 2,
        replyStatus: "PENDING",
        reviewedAt: new Date(now.getTime() - 45 * day),
        createdAt: new Date(now.getTime() - 45 * day),
      },
    ];

    const report = computeReviewVelocity(reviews, { monthlyTarget: 8, targetRating: 4.5 }, now);
    assert.equal(report.last7d, 3);
    assert.equal(report.last30d, 4);
    assert.equal(report.prev30d, 2);
    assert.equal(report.last90d, 6);
    assert.equal(report.momGrowthPct, 100);
    assert.equal(report.momentum, "ACCELERATING");
    assert.equal(report.avgResponseHours, 4);
    assert.equal(report.goalProgressPct, 50);
    assert.equal(report.monthlySeries.length, 6);
    assert.equal(report.monthlySeries[5].month, "2026-12");
  });

  it("benchmarks against local competitors using Bayesian ranking and overtake ETA projections", () => {
    const benchmark = benchmarkReviewsAgainstCompetitors(
      { name: "My Bakery", rating: 4.4, reviewCount: 30 },
      [
        { name: "Rival Alpha", rating: 4.6, reviewCount: 90, distanceKm: 1.2 },
        { name: "Rival Beta", rating: 4.2, reviewCount: 50, distanceKm: 2.1 },
        { name: "Tiny New Shop", rating: 5.0, reviewCount: 2, distanceKm: 0.8 },
      ],
      10,
    );

    assert.equal(benchmark.totalEntities, 4);
    assert.equal(benchmark.leaderboard[0].name, "Rival Alpha");
    // Tiny New Shop (2 reviews at 5.0) should rank below My Bakery (30 reviews at 4.4) under Bayesian weighting
    const myRank = benchmark.leaderboard.find((r) => r.isYou)!.rank;
    const tinyRank = benchmark.leaderboard.find((r) => r.name === "Tiny New Shop")!.rank;
    assert.ok(myRank < tinyRank);

    assert.equal(benchmark.leaderName, "Rival Alpha");
    assert.equal(benchmark.reviewsToBeatLeader, 61);
    assert.equal(benchmark.monthsToOvertakeLeader, 7); // ceil(61/10)
    assert.ok(benchmark.insights.length >= 2);
  });

  it("exports formula-safe CSV for the competitor review benchmark leaderboard", () => {
    const benchmark = benchmarkReviewsAgainstCompetitors(
      { name: "My Clinic", rating: 4.5, reviewCount: 40 },
      [{ name: "=CMD() Clinic", rating: 4.8, reviewCount: 100 }],
      10,
    );
    const csv = formatReviewBenchmarkCsv(benchmark);
    assert.ok(csv.includes("Rank,Business,Is You,Rating,Review Count"));
    assert.ok(csv.includes("'=CMD() Clinic"));
  });
});
