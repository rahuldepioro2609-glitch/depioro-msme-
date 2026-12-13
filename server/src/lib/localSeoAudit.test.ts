import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateLocalSeoAudit, formatLocalSeoAuditMarkdown } from "./localSeoAudit.js";

describe("localSeoAudit", () => {
  it("evaluates exactly 40 checks across 5 pillars totaling 100 max points", () => {
    const report = evaluateLocalSeoAudit({
      name: "Indore Fresh Mart",
      category: "Grocery Store",
      phone: "+91 98260 11111",
      address: "AB Road, Vijay Nagar",
      city: "Indore",
      pincode: "452010",
      websiteUrl: ["https", "://", "depioro.example", "/s/fresh"].join(""),
      storeEnabled: true,
      description:
        "Fresh groceries, organic grains, dairy, and same-day doorstep delivery across Vijay Nagar, Indore with instant UPI checkout.",
      hasBusinessHours: true,
      specialHoursCount: 3,
      gbpConnected: true,
      hasGooglePlaceOrMaps: true,
      hasGeoCoords: true,
      postsLast30d: 5,
      failedPosts: 0,
      activeProductsCount: 12,
      totalQuestions: 5,
      unansweredQuestions: 0,
      hasLogo: true,
      hasCover: true,
      uploadedMediaCount: 8,
      failedMediaCount: 0,
      mediaCategories: ["COVER", "EXTERIOR", "PRODUCT", "INTERIOR"],
      reviewCount: 65,
      avgRating: 4.7,
      daysSinceLatestReview: 4,
      repliedReviewsCount: 62,
      hasReviewUrl: true,
      trackedKeywordsCount: 10,
      keywordsCheckedRecently: true,
      top3KeywordsCount: 4,
      geoGridScansCount: 2,
      latestGeoGridSolv: 55,
      hasCompetitorSnapshot: true,
    });

    assert.equal(report.totalChecks, 40);
    assert.equal(report.pillars.length, 5);
    assert.equal(report.maxScore, 100);
    assert.equal(report.score, 100);
    assert.equal(report.passedChecks, 40);
    assert.equal(report.failedChecks, 0);
    assert.equal(report.grade, "A+");
    assert.equal(report.quickWins.length, 0);
    for (const p of report.pillars) {
      assert.equal(p.totalCount, 8);
      assert.equal(p.maxScore, 20);
    }
  });

  it("prioritizes top 5 highest-impact quick wins when a business has gaps", () => {
    const report = evaluateLocalSeoAudit({
      name: "New Shop",
      category: null,
      phone: "",
      address: null,
      city: null,
      pincode: null,
      websiteUrl: null,
      storeEnabled: false,
      description: "",
      hasBusinessHours: false,
      specialHoursCount: 0,
      gbpConnected: false,
      hasGooglePlaceOrMaps: false,
      hasGeoCoords: false,
      postsLast30d: 0,
      failedPosts: 2,
      activeProductsCount: 0,
      totalQuestions: 0,
      unansweredQuestions: 0,
      hasLogo: false,
      hasCover: false,
      uploadedMediaCount: 0,
      failedMediaCount: 1,
      mediaCategories: [],
      reviewCount: 0,
      avgRating: null,
      daysSinceLatestReview: null,
      repliedReviewsCount: 0,
      hasReviewUrl: false,
      trackedKeywordsCount: 0,
      keywordsCheckedRecently: false,
      top3KeywordsCount: 0,
      geoGridScansCount: 0,
      latestGeoGridSolv: null,
      hasCompetitorSnapshot: false,
    });

    assert.equal(report.totalChecks, 40);
    assert.equal(report.grade, "D");
    assert.equal(report.quickWins.length, 5);
    assert.equal(report.quickWins[0].maxPoints, 3);
    assert.equal(report.quickWins[0].impact, "HIGH");
  });

  it("scores intermediate review reply rates and partial media categories accurately", () => {
    const report = evaluateLocalSeoAudit({
      name: "Cafe Aroma",
      category: "Cafe",
      phone: "9826012345",
      address: "Palasia",
      city: "Indore",
      pincode: "452001",
      websiteUrl: null,
      storeEnabled: true,
      description: "Artisan coffee and fresh bakery in Palasia.",
      hasBusinessHours: true,
      specialHoursCount: 0,
      gbpConnected: true,
      hasGooglePlaceOrMaps: true,
      hasGeoCoords: true,
      postsLast30d: 2,
      failedPosts: 0,
      activeProductsCount: 5,
      totalQuestions: 2,
      unansweredQuestions: 1,
      hasLogo: true,
      hasCover: false,
      uploadedMediaCount: 3,
      failedMediaCount: 0,
      mediaCategories: ["COVER", "PRODUCT"],
      reviewCount: 20,
      avgRating: 4.3,
      daysSinceLatestReview: 12,
      repliedReviewsCount: 12, // 60% -> passes >=50%, fails >=90%
      hasReviewUrl: false,
      trackedKeywordsCount: 5,
      keywordsCheckedRecently: true,
      top3KeywordsCount: 2,
      geoGridScansCount: 1,
      latestGeoGridSolv: 25,
      hasCompetitorSnapshot: false,
    });

    const repPillar = report.pillars.find((p) => p.id === "REPUTATION")!;
    assert.equal(repPillar.checks.find((c) => c.id === "rep_reply_50")?.passed, true);
    assert.equal(repPillar.checks.find((c) => c.id === "rep_reply_90")?.passed, false);
    assert.equal(repPillar.checks.find((c) => c.id === "rep_rating_40")?.passed, true);
    assert.equal(repPillar.checks.find((c) => c.id === "rep_rating_45")?.passed, false);
  });

  it("formats a complete Markdown audit report with pillar scores and checklist", () => {
    const report = evaluateLocalSeoAudit({
      name: "Indore Bakery",
      category: "Bakery",
      phone: "9826012345",
      address: "MG Road",
      city: "Indore",
      pincode: "452001",
      storeEnabled: true,
      hasBusinessHours: true,
      specialHoursCount: 0,
      gbpConnected: false,
      hasGooglePlaceOrMaps: false,
      hasGeoCoords: false,
      postsLast30d: 0,
      failedPosts: 0,
      activeProductsCount: 4,
      totalQuestions: 0,
      unansweredQuestions: 0,
      hasLogo: false,
      hasCover: false,
      uploadedMediaCount: 0,
      failedMediaCount: 0,
      mediaCategories: [],
      reviewCount: 0,
      avgRating: null,
      daysSinceLatestReview: null,
      repliedReviewsCount: 0,
      hasReviewUrl: false,
      trackedKeywordsCount: 0,
      keywordsCheckedRecently: false,
      top3KeywordsCount: 0,
      geoGridScansCount: 0,
      latestGeoGridSolv: null,
      hasCompetitorSnapshot: false,
    });
    const md = formatLocalSeoAuditMarkdown(report, "Indore Bakery");
    assert.ok(md.includes("# DEPIORO AI — 40-Point Local SEO Audit"));
    assert.ok(md.includes("Business: Indore Bakery"));
    assert.ok(md.includes("## Top Quick Wins"));
    assert.ok(md.includes("### GBP Foundation & NAP"));
  });
});
