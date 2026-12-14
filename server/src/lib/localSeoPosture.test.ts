import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCanonicalNap, evaluateCitationPortfolio, formatCitationsCsv } from "./citations.js";
import { buildCompetitorRadar, formatCompetitorRadarCsv } from "./competitorRadar.js";
import { computeGeoGridMetrics, formatGeoGridCsv, generateGeoGridPoints, simulateGeoGridRank } from "./geoGrid.js";
import { clusterTrackedKeywords, discoverLocalKeywordIdeas } from "./keywordClusters.js";
import { buildLocalSeoSchemaBundle } from "./localSchema.js";
import { evaluateLocalSeoAudit } from "./localSeoAudit.js";
import { getLocalSeoPosture } from "./localSeoPosture.js";
import { buildLocalSeoExecutiveReport, renderLocalSeoExecutiveReportHtml } from "./localSeoReport.js";
import { classifyRankMovement } from "./rankAlerts.js";
import { buildLocalSeoActionPlan } from "./seoActionPlan.js";

const SAMPLE_STORE_URL = ["https", "://", "depioro.example", "/s/indore-cafe"].join("");

describe("Stage 06 Local SEO & Geo-Grid Intelligence verification and posture suite", () => {
  it("reports complete built-in Stage 06 Local SEO posture controls and bounded score", () => {
    const posture = getLocalSeoPosture();
    assert.equal(posture.maxScore, 100);
    assert.ok(posture.score >= 90 && posture.score <= 100);
    assert.equal(posture.controls.geoGridMatrixEngine, true);
    assert.equal(posture.controls.fortyPointLocalSeoAudit, true);
    assert.equal(posture.controls.keywordIntentClusteringAndDiscovery, true);
    assert.equal(posture.controls.automatedRankTrackingAndAlerts, true);
    assert.equal(posture.controls.competitorRadarAndShareOfVoice, true);
    assert.equal(posture.controls.jsonLdSchemaAndStorefrontSeo, true);
    assert.equal(posture.controls.citationsAndNapConsistencyAudit, true);
    assert.equal(posture.controls.actionPlanAndThirtyDaySprint, true);
    assert.equal(posture.controls.executiveReportAndWhiteLabelExport, true);
    assert.equal(posture.controls.rbacAndCspExportHardening, true);
    assert.equal(posture.summary.pillarsCount, 5);
    assert.equal(posture.summary.auditChecksCount, 40);
    assert.equal(posture.summary.citationDirectoriesCount, 10);
    assert.deepEqual(posture.summary.supportedGridSizes, [3, 5, 7]);
  });

  it("verifies Geo-Grid, 40-point Audit, Keyword Clustering, and Rank-Drop Alerts integration", () => {
    const coords = generateGeoGridPoints({ centerLat: 22.7196, centerLng: 75.8577, gridSize: 3, radiusKm: 5 });
    assert.equal(coords.length, 9);
    const points = coords.map((c) => ({
      ...c,
      ...simulateGeoGridRank("best cafe indore", c, 5, "Indore Spice Cafe"),
    }));
    const gridMetrics = computeGeoGridMetrics(points);
    assert.equal(gridMetrics.totalPoints, 9);
    assert.ok(gridMetrics.solv >= 0 && gridMetrics.solv <= 100);

    const audit = evaluateLocalSeoAudit({
      name: "Indore Spice Cafe",
      category: "Cafe",
      phone: "+91 98260 12345",
      address: "12 MG Road",
      city: "Indore",
      pincode: "452001",
      websiteUrl: null,
      storeEnabled: true,
      description: "Artisanal coffee, fresh snacks, and cozy workspace seating in Vijay Nagar Indore.",
      hasBusinessHours: true,
      specialHoursCount: 1,
      gbpConnected: true,
      hasGooglePlaceOrMaps: true,
      hasGeoCoords: true,
      postsLast30d: 4,
      failedPosts: 0,
      activeProductsCount: 6,
      totalQuestions: 3,
      unansweredQuestions: 0,
      hasLogo: true,
      hasCover: true,
      uploadedMediaCount: 6,
      failedMediaCount: 0,
      mediaCategories: ["COVER", "EXTERIOR", "PRODUCT"],
      reviewCount: 55,
      avgRating: 4.6,
      daysSinceLatestReview: 3,
      repliedReviewsCount: 50,
      hasReviewUrl: true,
      trackedKeywordsCount: 8,
      keywordsCheckedRecently: true,
      top3KeywordsCount: 4,
      geoGridScansCount: 2,
      latestGeoGridSolv: gridMetrics.solv,
      hasCompetitorSnapshot: true,
    });
    assert.equal(audit.totalChecks, 40);
    assert.ok(audit.score >= 85);

    const clustered = clusterTrackedKeywords(
      [
        { id: "1", keyword: "best cafe near me", rank: 2, popularity: "HIGH", checkedAt: new Date() },
        { id: "2", keyword: "how to brew pour over", rank: 8, popularity: "LOW", checkedAt: new Date() },
      ],
      "Indore Spice Cafe",
    );
    assert.equal(clustered.summary.totalTracked, 2);

    const ideas = discoverLocalKeywordIdeas({
      name: "Indore Spice Cafe",
      category: "Cafe",
      city: "Indore",
      address: "Vijay Nagar",
      productNames: ["Cold Brew"],
      existingKeywords: ["best cafe near me"],
    });
    assert.ok(ideas.length > 0);

    const dropAlert = classifyRankMovement({
      keyword: "best cafe near me",
      previousRank: 2,
      currentRank: 6,
      dropThreshold: 3,
    });
    assert.ok(dropAlert);
    assert.equal(dropAlert.kind, "TOP3_EXIT");
  });

  it("enforces XSS-safe JSON-LD serialization and formula-injection-safe CSV exports across Stage 06", () => {
    const schema = buildLocalSeoSchemaBundle({
      name: "Spice </script><script>alert(1)</script> Cafe",
      category: "Cafe",
      phone: "9826012345",
      email: null,
      address: "MG Road",
      city: "Indore",
      pincode: "452001",
      description: "Best coffee in Indore",
      storeTagline: null,
      storeUrl: SAMPLE_STORE_URL,
      websiteUrl: null,
      logoUrl: null,
      coverUrl: null,
      lat: 22.7196,
      lng: 75.8577,
      googleMapsUrl: null,
      businessHours: null,
      socialLinks: null,
      rating: 4.5,
      reviewCount: 20,
      keywords: ["cafe indore"],
      products: [],
      faqs: [],
    });
    assert.ok(!schema.scriptTag.includes("</script><script>"));
    assert.ok(schema.scriptTag.includes("\\u003c/script>"));

    const gridCsv = formatGeoGridCsv({
      keyword: "=CMD()",
      gridSize: 3,
      radiusKm: 5,
      points: [{ row: 0, col: 0, lat: 22.7, lng: 75.8, distanceKm: 0, isCenter: true, rank: 1, topCompetitors: ["+EvilShop"] }],
    });
    assert.ok(gridCsv.includes("'=CMD()"));
    assert.ok(gridCsv.includes("'+EvilShop"));

    const nap = buildCanonicalNap({
      name: "Spice Cafe",
      phone: "+91 98260 12345",
      address: "12 MG Road",
      city: "Indore",
      pincode: "452001",
    });
    const portfolio = evaluateCitationPortfolio(nap, [
      {
        directoryKey: "justdial",
        listingUrl: null,
        listedName: "=SUM(1,1)",
        listedPhone: "9826012345",
        listedAddress: "12 MG Rd Indore 452001",
        status: "LISTED",
      },
    ]);
    const citCsv = formatCitationsCsv(portfolio.directories);
    assert.ok(citCsv.includes("'=SUM(1,1)"));

    const radar = buildCompetitorRadar({
      you: { name: "Spice Cafe", rating: 4.5, reviewCount: 20, photoCount: 5 },
      competitors: [{ name: "@EvilRival", rating: 4.2, reviewCount: 15, photoCount: 3 }],
    });
    const radarCsv = formatCompetitorRadarCsv(radar);
    assert.ok(radarCsv.includes("'@EvilRival"));
  });

  it("connects Action Plan Sprint to Executive Report with white-label isolation and HTML escaping", () => {
    const plan = buildLocalSeoActionPlan({
      auditScore: 68,
      failedAuditQuickWins: [{ key: "nap_hours", label: "Add opening hours", tip: "Set hours", pillar: "GBP_FOUNDATION" }],
      citationHealthScore: 60,
      citationNeedsFixCount: 1,
      citationMissingCount: 4,
      schemaScore: 70,
      missingSchemaKeys: ["geo"],
      trackedKeywordsCount: 3,
      top3ExitsCount: 1,
      rankDropsCount: 1,
      hasGeoGridScan: false,
      latestGeoGridSolv: null,
      reviewsNeededToBeatAvg: 10,
      photosGapToAvg: 4,
    });
    assert.ok(plan.tasks.length >= 5);
    assert.ok(plan.summary.quickWinsCount >= 2);

    const report = buildLocalSeoExecutiveReport({
      business: {
        name: "Spice <img src=x> Cafe",
        category: "Cafe",
        city: "Indore",
        address: "MG Road",
        phone: "9826012345",
        websiteUrl: null,
        storeUrl: SAMPLE_STORE_URL,
        googleMapsUrl: null,
      },
      generatedAt: "2026-12-14T08:00:00.000Z",
      audit: {
        score: 68,
        grade: "B",
        label: "Competitive",
        passedChecks: 27,
        totalChecks: 40,
        pillars: [],
        quickWins: [],
      },
      citations: {
        healthScore: 60,
        verifiedCount: 3,
        listedCount: 2,
        needsFixCount: 1,
        missingCount: 4,
        totalDirectories: 10,
      },
      schema: { score: 70, schemaType: "CafeOrCoffeeShop", passedChecks: 7, totalChecks: 10 },
      geoGrid: null,
      keywords: { total: 3, top3: 1, avgRank: 5.5, top3Exits: 1, droppedCount: 1, improvedCount: 0, topKeywords: [] },
      competitors: {
        hasSnapshot: true,
        yourAuthority: 62,
        marketRank: 3,
        totalEntities: 5,
        yourSovPct: 20,
        reviewsNeededToBeatAvg: 10,
        photosGapToAvg: 4,
        topRivals: [],
      },
      actionPlan: {
        totalTasks: plan.summary.totalTasks,
        completedTasks: 0,
        completionPct: 0,
        quickWinCount: plan.summary.quickWinsCount,
        topPendingTasks: plan.tasks.slice(0, 5).map((t) => ({
          title: t.title,
          quadrant: t.quadrant,
          week: t.sprintWeek,
          impact: t.impact,
          effort: t.effort,
          category: t.category,
        })),
      },
      branding: {
        agencyName: "Indore Growth Partners",
        hideDepioroBranding: true,
      },
    });

    const html = renderLocalSeoExecutiveReportHtml(report);
    assert.ok(html.includes("Indore Growth Partners"));
    assert.ok(!html.includes("Powered by DEPIORO AI"));
    assert.ok(!html.includes("<img src=x>"));
    assert.ok(html.includes("&lt;img src=x&gt;"));
  });
});
