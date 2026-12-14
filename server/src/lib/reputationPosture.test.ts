import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getReputationPosture } from "./reputationPosture.js";
import {
  buildReputationExecutiveReport,
  formatReputationReportMarkdown,
  renderReputationReportHtml,
  sanitizeReputationBranding,
} from "./reputationReport.js";
import {
  aggregateMultiPlatformReviews,
  normalizePlatformConnections,
  parseBulkReviewsCsv,
  sanitizePlatformUrl,
} from "./reviewAggregator.js";
import { computeCampaignFunnelMetrics, evaluateFunnelRating } from "./reviewFunnel.js";
import { evaluateReputationHealth, formatReviewsIntelligenceCsv } from "./reviewIntelligence.js";
import { buildPrintableKitHtml, resolveQrKitConfig } from "./reviewPosterKit.js";
import { DEFAULT_REVIEW_POLICY, evaluateEscalationSla } from "./reviewSla.js";
import { normalizeBrandVoice, renderReviewTemplate } from "./reviewTemplates.js";
import {
  benchmarkReviewsAgainstCompetitors,
  computeReviewVelocity,
  formatReviewBenchmarkCsv,
} from "./reviewVelocity.js";
import {
  buildReviewWidgetPayload,
  normalizeReviewWidgetConfig,
  renderReviewWidgetHtml,
  renderTrustBadgeSvg,
} from "./reviewWidget.js";

const SAMPLE_GOOGLE_URL = ["https", "://", "g.page", "/r/indore-cafe/review"].join("");
const SAMPLE_UNSAFE_PROTO = ["java", "script:", "alert(1)"].join("");
const SAMPLE_QR_DATA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("Stage 07 Reviews & Reputation Management verification and posture suite", () => {
  it("reports complete built-in Stage 07 Reputation posture controls and bounded score", () => {
    const posture = getReputationPosture();
    assert.equal(posture.maxScore, 100);
    assert.ok(posture.score >= 90 && posture.score <= 100);
    assert.equal(posture.controls.sentimentAndTopicIntelligence, true);
    assert.equal(posture.controls.autoReplyRulesAndEscalationSla, true);
    assert.equal(posture.controls.reviewCampaignsAndSmartFunnel, true);
    assert.equal(posture.controls.qrPosterStudioAndPrintableKits, true);
    assert.equal(posture.controls.replyTemplatesAndBrandVoice, true);
    assert.equal(posture.controls.embeddableWidgetsAndTrustBadges, true);
    assert.equal(posture.controls.multiPlatformAggregatorAndBulkImport, true);
    assert.equal(posture.controls.velocityAnalyticsAndCompetitorBenchmark, true);
    assert.equal(posture.controls.executiveReportAndWhiteLabelExport, true);
    assert.equal(posture.controls.cspAndFormulaInjectionHardening, true);
    assert.equal(posture.summary.supportedPlatformsCount, 9);
    assert.equal(posture.summary.sentimentTopicsCount, 7);
    assert.equal(posture.summary.qrKitFormatsCount, 4);
    assert.equal(posture.summary.widgetLayoutsCount, 5);
    assert.equal(posture.summary.starterTemplatesCount, 9);
  });

  it("verifies cross-engine Stage 07 pipeline from multi-platform reviews through sentiment, SLA, funnel, templates, and velocity", () => {
    const now = new Date("2026-12-14T12:00:00.000Z");
    const csv = [
      "author,rating,text,date,source",
      "Aarav,5,Bahut badhiya coffee and friendly staff!,2026-12-10,GOOGLE",
      "Priya,5,Fast delivery and fresh quality,2026-12-08,JUSTDIAL",
      "Rohan,2,Very slow service and rude staff,2026-12-13,ZOMATO",
    ].join("\n");

    const parsed = parseBulkReviewsCsv(csv, "GOOGLE", 50);
    assert.equal(parsed.reviews.length, 3);
    assert.equal(parsed.errors.length, 0);

    const reviews = parsed.reviews.map((r, i) => ({
      id: `rev-${i + 1}`,
      author: r.author,
      rating: r.rating,
      text: r.text,
      source: r.source,
      replyStatus: i < 2 ? "REPLIED" : "PENDING",
      reviewedAt: r.reviewedAt,
      createdAt: r.reviewedAt ?? now,
      repliedAt: i < 2 ? new Date((r.reviewedAt ?? now).getTime() + 2 * 3_600_000) : null,
    }));

    const health = evaluateReputationHealth(reviews, now);
    assert.equal(health.totalReviews, 3);
    assert.equal(health.urgentUnrepliedCount, 1);
    assert.ok(health.topPraiseTopics.length > 0);
    assert.ok(health.topComplaintTopics.length > 0);

    const sla = evaluateEscalationSla(reviews, { ...DEFAULT_REVIEW_POLICY, slaHours: 4 }, now);
    assert.equal(sla.breachedCount, 1);

    const routeHappy = evaluateFunnelRating(5, 4, SAMPLE_GOOGLE_URL);
    const routeUnhappy = evaluateFunnelRating(2, 4, SAMPLE_GOOGLE_URL);
    assert.equal(routeHappy.routeTaken, "GOOGLE_REDIRECT");
    assert.equal(routeUnhappy.routeTaken, "PRIVATE_FEEDBACK");

    const funnelMetrics = computeCampaignFunnelMetrics({
      sentCount: 20,
      clicksCount: 10,
      positiveCount: 8,
      privateFeedbackCount: 2,
    });
    assert.equal(funnelMetrics.clickThroughRatePct, 50);
    assert.equal(funnelMetrics.positiveSharePct, 80);

    const voice = normalizeBrandVoice({ signature: "Team Spice Cafe", includeEmojis: true }, "hinglish", "9826012345");
    const rendered = renderReviewTemplate(
      "Thank you {{customer_name}} for visiting {{business_name}}!",
      { customerName: "Aarav", businessName: "Indore Spice Cafe", rating: 5, city: "Indore", phone: "9826012345" },
      voice,
    );
    assert.ok(rendered.includes("Aarav"));
    assert.ok(rendered.includes("Team Spice Cafe"));

    const connections = normalizePlatformConnections({}, SAMPLE_GOOGLE_URL);
    const rollup = aggregateMultiPlatformReviews(reviews, connections);
    assert.equal(rollup.summary.activePlatformsCount, 3);

    const velocity = computeReviewVelocity(reviews, { monthlyTarget: 10, targetRating: 4.5 }, now);
    assert.equal(velocity.last30d, 3);
    assert.equal(velocity.avgResponseHours, 2);

    const benchmark = benchmarkReviewsAgainstCompetitors(
      { name: "Indore Spice Cafe", rating: 4.0, reviewCount: 3 },
      [{ name: "Rival Roasters", rating: 4.4, reviewCount: 25 }],
      velocity.velocityPerMonth,
    );
    assert.equal(benchmark.leaderName, "Rival Roasters");
    assert.equal(benchmark.reviewsToBeatLeader, 23);
  });

  it("enforces OWASP CSV formula neutralization, XSS escaping, and URL sanitization across all Stage 07 exporters", () => {
    const evilHealth = evaluateReputationHealth([
      {
        id: "r1",
        author: "=CMD|'/C calc'!A0",
        rating: 5,
        text: "+SUM(1,1) great food",
        replyStatus: "PENDING",
        source: "GOOGLE",
        createdAt: new Date(),
      },
    ]);
    const intelCsv = formatReviewsIntelligenceCsv(evilHealth.analyzedReviews);
    assert.ok(intelCsv.includes("'=CMD"));
    assert.ok(intelCsv.includes("'+SUM(1,1)"));

    const bench = benchmarkReviewsAgainstCompetitors(
      { name: "Safe Shop", rating: 4.5, reviewCount: 10 },
      [{ name: "@EvilRival", rating: 4.8, reviewCount: 20 }],
      4,
    );
    const benchCsv = formatReviewBenchmarkCsv(bench);
    assert.ok(benchCsv.includes("'@EvilRival"));

    assert.equal(sanitizePlatformUrl(SAMPLE_UNSAFE_PROTO), null);
    const branding = sanitizeReputationBranding({
      agencyWebsite: SAMPLE_UNSAFE_PROTO,
      accentColor: "red;background:url(x)",
    });
    assert.equal(branding.agencyWebsite, null);
    assert.equal(branding.accentColor, "#4F46E5");

    const qrCfg = resolveQrKitConfig({
      businessName: "Cafe <script>alert(1)</script>",
      city: "Indore",
      targetUrl: SAMPLE_GOOGLE_URL,
      targetLabel: "Google Review",
      format: "A4_POSTER",
      theme: "emerald",
      language: "english",
    });
    const qrHtml = buildPrintableKitHtml(qrCfg, SAMPLE_QR_DATA);
    assert.ok(!qrHtml.includes("<script>alert(1)</script>"));
    assert.ok(qrHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));

    const widgetCfg = normalizeReviewWidgetConfig({ enabled: true, layout: "GRID" }, "#4F46E5");
    const widgetPayload = buildReviewWidgetPayload({
      business: { name: "Cafe <img src=x>", city: "Indore", category: "Cafe", slug: "cafe" },
      reviews: [
        {
          id: "w1",
          author: "<b>Rahul</b>",
          rating: 5,
          text: "Awesome <script>x</script>",
          reply: null,
          replyStatus: "PENDING",
          reviewedAt: new Date(),
          createdAt: new Date(),
        },
      ],
      config: widgetCfg,
      ctaUrl: SAMPLE_GOOGLE_URL,
    });
    const widgetHtml = renderReviewWidgetHtml(widgetPayload);
    assert.ok(!widgetHtml.includes("<script>x</script>"));
    assert.ok(widgetHtml.includes("&lt;script&gt;x&lt;/script&gt;"));

    const badgeSvg = renderTrustBadgeSvg(widgetPayload);
    assert.ok(!badgeSvg.includes("<img src=x>"));
    assert.ok(badgeSvg.includes("&lt;img src=x&gt;"));
  });

  it("synthesizes Executive Reputation Report with white-label isolation across HTML and Markdown exports", () => {
    const report = buildReputationExecutiveReport({
      business: { name: "Indore <svg onload=1> Cafe", category: "Cafe", city: "Indore", googleMapsUrl: SAMPLE_GOOGLE_URL },
      generatedAt: "2026-12-14T12:00:00.000Z",
      health: {
        healthScore: 86,
        grade: "A",
        label: "Strong Reputation",
        totalReviews: 48,
        avgRating: 4.7,
        replyRatePct: 92,
        positivePct: 90,
        urgentUnrepliedCount: 0,
        topPraiseTopics: ["Quality & Product"],
        topComplaintTopics: [],
      },
      sla: { autoReplyEnabled: true, slaHours: 4, compliancePct: 100, breachedCount: 0, atRiskCount: 0 },
      funnel: { activeCampaigns: 2, totalSent: 50, totalClicks: 30, positiveRedirects: 24, privateFeedback: 3, unresolvedFeedback: 0 },
      platforms: {
        activePlatformsCount: 3,
        connectedPlatformsCount: 4,
        weightedAverageRating: 4.7,
        topPlatforms: [{ label: "Google", count: 35, avgRating: 4.8, responseRatePct: 94 }],
      },
      velocity: {
        last30d: 12,
        prev30d: 8,
        momGrowthPct: 50,
        momentum: "ACCELERATING",
        monthlyTarget: 10,
        goalProgressPct: 100,
        avgResponseHours: 1.5,
        targetRating: 4.8,
        fiveStarNeeded: 6,
      },
      benchmark: {
        hasSnapshot: true,
        yourRatingRank: 1,
        yourVolumeRank: 2,
        totalEntities: 6,
        marketAvgRating: 4.3,
        marketAvgReviews: 30,
        leaderName: "Bean House",
        leaderReviews: 60,
        reviewsToBeatLeader: 13,
        monthsToOvertakeLeader: 2,
      },
      readiness: { templatesCount: 9, brandVoiceConfigured: true, widgetEnabled: true, storefrontProofEnabled: true },
      branding: {
        agencyName: "Malwa Digital Agency",
        hideDepioroBranding: true,
      },
    });

    assert.ok(report.overallScore >= 85);
    assert.ok(report.grade === "A+" || report.grade === "A");

    const html = renderReputationReportHtml(report);
    assert.ok(html.includes("Malwa Digital Agency"));
    assert.ok(!html.includes("Powered by DEPIORO AI"));
    assert.ok(!html.includes("<svg onload=1>"));
    assert.ok(html.includes("&lt;svg onload=1&gt;"));

    const md = formatReputationReportMarkdown(report);
    assert.ok(md.includes("# Malwa Digital Agency — Executive Reputation Report"));
    assert.ok(!md.includes("Generated by DEPIORO AI"));
    assert.ok(md.includes("## Recommended 30-Day Action Plan"));
  });
});
