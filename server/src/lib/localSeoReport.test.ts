import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLocalSeoExecutiveReport,
  formatLocalSeoExecutiveReportMarkdown,
  renderLocalSeoExecutiveReportHtml,
  sanitizeWhiteLabelBranding,
  type LocalSeoExecutiveReportInput,
} from "./localSeoReport.js";

const SAMPLE_STORE_URL = ["https", "://", "depioro.example", "/s/indore-cafe"].join("");
const SAMPLE_AGENCY_URL = ["https", "://", "growthagency.example"].join("");

function makeSampleInput(overrides: Partial<LocalSeoExecutiveReportInput> = {}): LocalSeoExecutiveReportInput {
  return {
    business: {
      name: "Indore Spice Cafe",
      category: "Cafe",
      city: "Indore",
      address: "12 MG Road, Vijay Nagar",
      phone: "+91 98260 12345",
      websiteUrl: null,
      storeUrl: SAMPLE_STORE_URL,
      googleMapsUrl: null,
    },
    generatedAt: "2026-12-14T07:30:00.000Z",
    audit: {
      score: 82,
      grade: "A",
      label: "Strong Local SEO",
      passedChecks: 33,
      totalChecks: 40,
      pillars: [
        { id: "GBP_FOUNDATION", title: "GBP Foundation & NAP", score: 18, maxScore: 20, passedCount: 7, totalCount: 8 },
      ],
      quickWins: [{ label: "Add holiday hours", tip: "Set Diwali hours", maxPoints: 2 }],
    },
    citations: {
      healthScore: 76,
      verifiedCount: 5,
      listedCount: 2,
      needsFixCount: 1,
      missingCount: 2,
      totalDirectories: 10,
    },
    schema: {
      score: 90,
      schemaType: "CafeOrCoffeeShop",
      passedChecks: 9,
      totalChecks: 10,
    },
    geoGrid: {
      scansCount: 3,
      latestKeyword: "best cafe indore",
      latestGridSize: 5,
      latestSolv: 64,
      latestArp: 3.2,
      top3Count: 16,
      totalPoints: 25,
    },
    keywords: {
      total: 10,
      top3: 6,
      avgRank: 4.1,
      top3Exits: 0,
      droppedCount: 1,
      improvedCount: 3,
      topKeywords: [
        { keyword: "best cafe indore", rank: 1, popularity: "HIGH" },
        { keyword: "coffee shop vijay nagar", rank: 2, popularity: "MEDIUM" },
      ],
    },
    competitors: {
      hasSnapshot: true,
      yourAuthority: 78,
      marketRank: 2,
      totalEntities: 6,
      yourSovPct: 48,
      reviewsNeededToBeatAvg: 12,
      photosGapToAvg: 0,
      topRivals: [
        { name: "Brew House Indore", authorityScore: 84, rating: 4.6, reviewCount: 210, threatLevel: "HIGH" },
      ],
    },
    actionPlan: {
      totalTasks: 8,
      completedTasks: 3,
      completionPct: 38,
      quickWinCount: 3,
      topPendingTasks: [
        {
          title: "Fix NAP mismatch on Justdial",
          quadrant: "QUICK_WIN",
          week: 1,
          impact: "HIGH",
          effort: "LOW",
          category: "Citations",
        },
      ],
    },
    ...overrides,
  };
}

test("buildLocalSeoExecutiveReport computes weighted 6-engine executive score and grade", () => {
  const report = buildLocalSeoExecutiveReport(makeSampleInput());
  // Weighted: 82*0.30 (24.6) + 76*0.15 (11.4) + 90*0.15 (13.5) + 64*0.15 (9.6) + 72*0.15 (10.8) + 78*0.10 (7.8) = 77.7 -> 78
  assert.equal(report.executiveScore, 78);
  assert.equal(report.executiveGrade, "B");
  assert.equal(report.scoreBreakdown.length, 6);
  assert.equal(report.scoreBreakdown.reduce((s, d) => s + d.weightPct, 0), 100);
  assert.ok(report.highlights.length >= 2);
  assert.ok(report.risks.some((r) => r.includes("NAP drift")));
  assert.ok(report.risks.some((r) => r.includes("+12 Google reviews")));
});

test("sanitizeWhiteLabelBranding validates hex colors, URLs, and hideDepioroBranding defaults", () => {
  const clean = sanitizeWhiteLabelBranding({
    agencyName: "  Apex Local Media  ",
    agencyWebsite: SAMPLE_AGENCY_URL,
    accentColor: "#0ea5e9",
    preparedFor: "Rahul",
    hideDepioroBranding: true,
  });
  assert.equal(clean.agencyName, "Apex Local Media");
  assert.equal(clean.accentColor, "#0EA5E9");
  assert.equal(clean.agencyWebsite, `${SAMPLE_AGENCY_URL}/`);
  assert.equal(clean.hideDepioroBranding, true);

  const fallback = sanitizeWhiteLabelBranding({
    agencyWebsite: "javascript:alert(1)",
    accentColor: "red;background:url(x)",
    hideDepioroBranding: false,
  });
  assert.equal(fallback.agencyName, "DEPIORO AI");
  assert.equal(fallback.agencyWebsite, null);
  assert.equal(fallback.accentColor, "#4F46E5");
});

test("renderLocalSeoExecutiveReportHtml escapes untrusted strings and respects white-label branding", () => {
  const report = buildLocalSeoExecutiveReport(
    makeSampleInput({
      business: {
        name: `Spice <script>alert(1)</script> Cafe`,
        category: "Cafe",
        city: "Indore",
        address: "MG Road",
        phone: "9826012345",
        websiteUrl: null,
        storeUrl: SAMPLE_STORE_URL,
        googleMapsUrl: null,
      },
      branding: {
        agencyName: "Zenith Digital",
        accentColor: "#10B981",
        preparedFor: "Owner <img src=x>",
        executiveNote: "Focus on Vijay Nagar reviews this month.",
        hideDepioroBranding: true,
      },
    }),
  );

  const html = renderLocalSeoExecutiveReportHtml(report);
  assert.ok(html.includes("@media print"));
  assert.ok(html.includes("Zenith Digital"));
  assert.ok(html.includes("#10B981"));
  assert.ok(html.includes("Focus on Vijay Nagar reviews this month."));
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!html.includes("<img src=x>"));
  assert.ok(!html.includes("Powered by DEPIORO AI"));
});

test("formatLocalSeoExecutiveReportMarkdown outputs structured sections and handles empty signals", () => {
  const report = buildLocalSeoExecutiveReport(
    makeSampleInput({
      geoGrid: null,
      keywords: {
        total: 0,
        top3: 0,
        avgRank: null,
        top3Exits: 0,
        droppedCount: 0,
        improvedCount: 0,
        topKeywords: [],
      },
      competitors: {
        hasSnapshot: false,
        yourAuthority: 0,
        marketRank: null,
        totalEntities: 0,
        yourSovPct: 0,
        reviewsNeededToBeatAvg: 0,
        photosGapToAvg: 0,
        topRivals: [],
      },
    }),
  );
  const md = formatLocalSeoExecutiveReportMarkdown(report);
  assert.ok(md.includes("# Indore Spice Cafe — Local SEO Executive Report"));
  assert.ok(md.includes("## 6-Engine Score Breakdown"));
  assert.ok(md.includes("No Geo-Grid scan run yet"));
  assert.ok(md.includes("Powered by DEPIORO AI"));
});
