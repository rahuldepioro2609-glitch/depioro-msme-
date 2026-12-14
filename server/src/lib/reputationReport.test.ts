import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildReputationExecutiveReport,
  formatReputationReportMarkdown,
  renderReputationReportHtml,
  sanitizeReputationBranding,
  type ReputationExecutiveReportInput,
} from "./reputationReport.js";

function sampleInput(): ReputationExecutiveReportInput {
  return {
    business: { name: "Indore Spice Kitchen", category: "Restaurant", city: "Indore", googleMapsUrl: null },
    generatedAt: "2026-12-14T10:00:00Z",
    health: {
      healthScore: 86,
      grade: "A",
      label: "Strong Reputation",
      totalReviews: 84,
      avgRating: 4.6,
      replyRatePct: 92,
      positivePct: 88,
      urgentUnrepliedCount: 1,
      topPraiseTopics: ["Quality & Product", "Staff & Service"],
      topComplaintTopics: ["Speed & Delivery"],
    },
    sla: {
      autoReplyEnabled: true,
      slaHours: 4,
      compliancePct: 95,
      breachedCount: 0,
      atRiskCount: 1,
    },
    funnel: {
      activeCampaigns: 2,
      totalSent: 120,
      totalClicks: 65,
      positiveRedirects: 48,
      privateFeedback: 5,
      unresolvedFeedback: 1,
    },
    platforms: {
      activePlatformsCount: 3,
      connectedPlatformsCount: 4,
      weightedAverageRating: 4.6,
      topPlatforms: [
        { label: "Google", count: 60, avgRating: 4.7, responseRatePct: 95 },
        { label: "Zomato", count: 16, avgRating: 4.4, responseRatePct: 88 },
        { label: "Justdial", count: 8, avgRating: 4.5, responseRatePct: 75 },
      ],
    },
    velocity: {
      last30d: 14,
      prev30d: 9,
      momGrowthPct: 56,
      momentum: "ACCELERATING",
      monthlyTarget: 12,
      goalProgressPct: 100,
      avgResponseHours: 3.2,
      targetRating: 4.7,
      fiveStarNeeded: 28,
    },
    benchmark: {
      hasSnapshot: true,
      yourRatingRank: 1,
      yourVolumeRank: 2,
      totalEntities: 6,
      marketAvgRating: 4.3,
      marketAvgReviews: 62,
      leaderName: "Royal Thali House",
      leaderReviews: 110,
      reviewsToBeatLeader: 27,
      monthsToOvertakeLeader: 2,
    },
    readiness: {
      templatesCount: 9,
      brandVoiceConfigured: true,
      widgetEnabled: true,
      storefrontProofEnabled: true,
    },
  };
}

describe("reputationReport", () => {
  it("sanitizes white-label agency branding and rejects unsafe accent colors or URLs", () => {
    const clean = sanitizeReputationBranding({
      agencyName: "GrowthPulse Agency",
      agencyWebsite: ["javascript", ":alert(1)"].join(""),
      accentColor: "red;background:url(x)",
      hideDepioroBranding: true,
    });
    assert.equal(clean.agencyName, "GrowthPulse Agency");
    assert.equal(clean.agencyWebsite, null);
    assert.equal(clean.accentColor, "#4F46E5");
    assert.equal(clean.hideDepioroBranding, true);
  });

  it("synthesizes 5 reputation pillars into a bounded 0-100 executive score with highlights and risks", () => {
    const report = buildReputationExecutiveReport(sampleInput());
    assert.ok(report.overallScore >= 85 && report.overallScore <= 100);
    assert.ok(["A+", "A"].includes(report.grade));
    assert.equal(report.engines.length, 5);
    assert.ok(report.highlights.some((h) => h.includes("4.6★")));
    assert.ok(report.risks.some((r) => r.includes("Royal Thali House")));
    assert.ok(report.nextActions.length >= 1);
  });

  it("renders XSS-safe white-label HTML report and hides Depioro footer when requested", () => {
    const input = sampleInput();
    input.branding = {
      agencyName: "<script>alert(1)</script>Alpha Digital",
      accentColor: "#059669",
      preparedFor: "Rahul & Team",
      executiveNote: "Q4 review velocity jumped +56%.",
      hideDepioroBranding: true,
    };
    const report = buildReputationExecutiveReport(input);
    const html = renderReputationReportHtml(report);
    assert.ok(!html.includes("<script>alert(1)</script>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;Alpha Digital"));
    assert.ok(html.includes("#059669"));
    assert.ok(html.includes("Confidential Client Report"));
    assert.ok(!html.includes("Powered by DEPIORO AI"));
  });

  it("formats a clean Markdown report with platform breakdown and next actions", () => {
    const report = buildReputationExecutiveReport(sampleInput());
    const md = formatReputationReportMarkdown(report);
    assert.ok(md.includes("# DEPIORO AI — Executive Reputation Report"));
    assert.ok(md.includes("## 5-Pillar Reputation Scorecard"));
    assert.ok(md.includes("| Google | 60 | 4.7★ | 95% |"));
    assert.ok(md.includes("## Recommended 30-Day Action Plan"));
  });
});
