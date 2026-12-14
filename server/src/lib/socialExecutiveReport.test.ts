import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSocialExecutiveReport,
  formatSocialExecutiveReportMarkdown,
  normalizeSocialReportBranding,
  renderSocialExecutiveReportHtml,
} from "./socialExecutiveReport.js";

describe("socialExecutiveReport (Phase 89)", () => {
  it("computes high 5-pillar score and Grade A+ for a healthy social workspace", () => {
    const report = buildSocialExecutiveReport({
      businessName: "Malwa Saree House",
      city: "Indore",
      windowDays: 30,
      tokenEncrypted: true,
      facebookConnected: true,
      instagramConnected: true,
      publishedCount: 10,
      scheduledCount: 4,
      failedCount: 0,
      totalReach: 6400,
      totalEngagements: 384,
      avgEngagementRatePct: 6,
      reachDeltaPct: 18,
      inboxTotal: 12,
      inboxReplied: 12,
      inboxHighIntentLeads: 4,
      evergreenEnabled: true,
      evergreenRecycledCount: 3,
      topHashtag: "#indorefashion",
      abExperimentsCount: 2,
      topPosts: [
        { headline: "Diwali Silk Reel", format: "REEL", reach: 2400, engagements: 180, engagementRatePct: 7.5 },
      ],
    });

    assert.ok(report.overallScore >= 90);
    assert.equal(report.grade, "A+");
    assert.equal(report.pillars.length, 5);
    assert.equal(report.risks.length, 0);
    assert.ok(report.highlights.length >= 3);
  });

  it("flags risks and lower grade for disconnected workspace with failed queue items", () => {
    const report = buildSocialExecutiveReport({
      businessName: "Local Mart",
      city: null,
      windowDays: 30,
      tokenEncrypted: false,
      facebookConnected: false,
      instagramConnected: false,
      publishedCount: 1,
      scheduledCount: 0,
      failedCount: 3,
      totalReach: 120,
      totalEngagements: 2,
      avgEngagementRatePct: 1.7,
      reachDeltaPct: -20,
      inboxTotal: 5,
      inboxReplied: 1,
      inboxHighIntentLeads: 2,
      evergreenEnabled: false,
      evergreenRecycledCount: 0,
      topHashtag: null,
      abExperimentsCount: 0,
      topPosts: [],
    });

    assert.ok(report.overallScore < 50);
    assert.equal(report.grade, "D");
    assert.ok(report.risks.length >= 2);
    assert.ok(report.nextActions.length >= 3);
  });

  it("sanitizes white-label branding and escapes XSS payloads in HTML export", () => {
    const branding = normalizeSocialReportBranding({
      agencyName: "<script>alert(1)</script>Growth Co",
      accentColor: "javascript:alert(1)",
      executiveNote: "<b>Great Q4</b>",
      hideDepioroBranding: true,
    });
    assert.equal(branding.accentColor, "#7657F6");

    const report = buildSocialExecutiveReport({
      businessName: "Shop <img src=x onerror=alert(1)>",
      city: "Indore",
      windowDays: 30,
      tokenEncrypted: true,
      facebookConnected: true,
      instagramConnected: false,
      publishedCount: 4,
      scheduledCount: 1,
      failedCount: 0,
      totalReach: 1000,
      totalEngagements: 45,
      avgEngagementRatePct: 4.5,
      reachDeltaPct: 5,
      inboxTotal: 0,
      inboxReplied: 0,
      inboxHighIntentLeads: 0,
      evergreenEnabled: true,
      evergreenRecycledCount: 1,
      topHashtag: "#indore",
      abExperimentsCount: 0,
      topPosts: [],
      branding,
    });

    const html = renderSocialExecutiveReportHtml(report);
    assert.ok(!html.includes("<script>alert(1)</script>"));
    assert.ok(!html.includes("<img src=x"));
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(html.includes("Confidential Client Report"));
  });

  it("exports structured Markdown brief with agency attribution", () => {
    const report = buildSocialExecutiveReport({
      businessName: "Apex Salon",
      city: "Bhopal",
      windowDays: 7,
      tokenEncrypted: true,
      facebookConnected: true,
      instagramConnected: true,
      publishedCount: 3,
      scheduledCount: 2,
      failedCount: 0,
      totalReach: 1500,
      totalEngagements: 90,
      avgEngagementRatePct: 6,
      reachDeltaPct: 12,
      inboxTotal: 4,
      inboxReplied: 4,
      inboxHighIntentLeads: 1,
      evergreenEnabled: true,
      evergreenRecycledCount: 1,
      topHashtag: "#bhopalsalon",
      abExperimentsCount: 1,
      topPosts: [],
      branding: { agencyName: "Spark Digital", executiveNote: "Strong weekly growth." },
    });

    const md = formatSocialExecutiveReportMarkdown(report);
    assert.ok(md.includes("# Apex Salon — Social Media Executive Report (7d)"));
    assert.ok(md.includes("Spark Digital"));
    assert.ok(md.includes("Strong weekly growth."));
  });
});
