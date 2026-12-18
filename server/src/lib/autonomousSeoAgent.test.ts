import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeSeoAgentSummary,
  evaluateLocalSeoSignals,
  formatSeoAgentActionsCsv,
  normalizeSeoAgentConfig,
} from "./autonomousSeoAgent.js";

describe("autonomousSeoAgent (Phase 123)", () => {
  it("normalizes config bounds and defaults cleanly", () => {
    const cfg = normalizeSeoAgentConfig({
      enabled: true,
      cadence: "INVALID",
      maxRecommendationsPerRun: 99,
      focusAreas: ["GBP_POSTS", "UNKNOWN_AREA"],
    });
    assert.equal(cfg.cadence, "WEEKLY");
    assert.equal(cfg.maxRecommendationsPerRun, 10);
    assert.deepEqual(cfg.focusAreas, ["GBP_POSTS"]);
  });

  it("scores weak Local SEO signals accurately and prioritizes CRITICAL actions first", () => {
    const result = evaluateLocalSeoSignals({
      businessName: "Rajwada Electronics",
      city: "Indore",
      daysSinceLastGbpPost: null,
      totalGbpPosts30d: 0,
      totalGbpPhotos: 1,
      trackedKeywordsCount: 0,
      top3KeywordsCount: 0,
      droppingKeywords: [],
      citationsTotal: 2,
      citationsVerified: 0,
      driftedCitations: [{ directoryName: "Justdial", status: "NEEDS_FIX", napScore: 60 }],
      totalReviews: 12,
      avgRating: 3.9,
      unrepliedReviewsCount: 4,
      latestGeoGridSolv: 22,
      latestGeoGridKeyword: "electronics shop Indore",
    });

    assert.ok(result.seoHealthScore < 45);
    assert.equal(result.grade, "D");
    assert.equal(result.diagnostics.gbpPostFreshness, "MISSING");
    assert.equal(result.diagnostics.citationConsistency, "DRIFTED");
    assert.equal(result.recommendations.length, 5);
    assert.equal(result.recommendations[0].priority, "CRITICAL");
  });

  it("produces high score and zero unneeded actions for a healthy Local SEO workspace", () => {
    const result = evaluateLocalSeoSignals({
      businessName: "Indore Organic Mart",
      city: "Indore",
      daysSinceLastGbpPost: 3,
      totalGbpPosts30d: 4,
      totalGbpPhotos: 12,
      trackedKeywordsCount: 6,
      top3KeywordsCount: 5,
      droppingKeywords: [],
      citationsTotal: 5,
      citationsVerified: 5,
      driftedCitations: [],
      totalReviews: 45,
      avgRating: 4.8,
      unrepliedReviewsCount: 0,
      latestGeoGridSolv: 78,
      latestGeoGridKeyword: "organic store Indore",
    });

    assert.equal(result.seoHealthScore, 100);
    assert.equal(result.grade, "A+");
    assert.equal(result.recommendations.length, 0);
  });

  it("computes summary metrics and neutralizes CSV formula injection", () => {
    const cfg = normalizeSeoAgentConfig({
      lastScore: 76,
      runs: [{ id: "r1", ranAt: "2026-12-18T10:00:00Z", seoHealthScore: 76, grade: "B", findingsCount: 2, newActionsCount: 2, autoQueuedCount: 1 }],
      actions: [
        {
          id: "act_1",
          fingerprint: "fp_1",
          focusArea: "GBP_POSTS",
          priority: "CRITICAL",
          toolKey: "publish_gbp_update",
          title: "=CMD|calc",
          rationale: "+12% uplift",
          expectedImpact: "@boost",
          payloadSummary: "test",
          status: "OPEN",
          createdAt: "2026-12-18T10:00:00Z",
          updatedAt: "2026-12-18T10:00:00Z",
        },
      ],
    });

    const summary = computeSeoAgentSummary(cfg);
    assert.equal(summary.openRecommendations, 1);
    assert.equal(summary.criticalOpen, 1);
    assert.equal(summary.totalRuns, 1);

    const csv = formatSeoAgentActionsCsv(cfg.actions);
    assert.ok(csv.includes("\"'=CMD|calc\""));
    assert.ok(csv.includes("\"'+12% uplift\""));
    assert.ok(csv.includes("\"'@boost\""));
  });
});
