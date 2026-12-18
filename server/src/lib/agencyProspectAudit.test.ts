import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildProspectAuditSummary,
  evaluateProspectAudit,
  formatProspectAuditsCsv,
  generateProspectAuditToken,
  normalizeProspectAuditStore,
  renderProspectAuditPdfHtml,
  verifyProspectAuditToken,
} from "./agencyProspectAudit.js";

describe("Phase 148 — Agency Prospecting Audit Tool", () => {
  it("evaluates 5-pillar local growth scores, gaps, quick wins, and retainer tiers", () => {
    const weak = evaluateProspectAudit({
      businessName: "Sharma Dental Clinic",
      category: "Dental Clinic",
      city: "Indore",
      gbpClaimed: false,
      googleRating: 3.7,
      reviewCount: 12,
      repliedReviewPct: 10,
      photoCount: 3,
      postsLast30Days: 0,
      hasWebsite: false,
      hasWhatsappBooking: false,
      hasSocialPresence: false,
      topCompetitorRating: 4.8,
      topCompetitorReviews: 240,
    });

    assert.equal(weak.opportunityLevel, "HIGH");
    assert.ok(weak.overallScore < 45);
    assert.equal(weak.grade, "D");
    assert.equal(weak.pillars.length, 5);
    assert.ok(weak.criticalGaps.length >= 4);
    assert.ok(weak.quickWins.length >= 4);
    assert.equal(weak.recommendedRetainerPaise, 1_999_900);

    const strong = evaluateProspectAudit({
      businessName: "Apex Wellness Studio",
      category: "Wellness",
      city: "Pune",
      gbpClaimed: true,
      googleRating: 4.8,
      reviewCount: 180,
      repliedReviewPct: 95,
      photoCount: 35,
      postsLast30Days: 6,
      hasWebsite: true,
      hasWhatsappBooking: true,
      hasSocialPresence: true,
      topCompetitorRating: 4.6,
      topCompetitorReviews: 140,
    });

    assert.equal(strong.opportunityLevel, "LOW");
    assert.ok(strong.overallScore >= 90);
    assert.equal(strong.grade, "A+");
  });

  it("generates opaque dp_aud_ tokens and verifies hashes in constant time", () => {
    const { rawToken, tokenHash, tokenPrefix } = generateProspectAuditToken();
    assert.ok(rawToken.startsWith("dp_aud_"));
    assert.equal(tokenHash.length, 64);
    assert.equal(tokenPrefix, rawToken.slice(0, 14));
    assert.equal(verifyProspectAuditToken(rawToken, tokenHash), true);
    assert.equal(verifyProspectAuditToken(`${rawToken}x`, tokenHash), false);
    assert.equal(verifyProspectAuditToken("", tokenHash), false);
  });

  it("summarizes prospecting pipeline KPIs and neutralizes CSV formula injection", () => {
    const evalWeak = evaluateProspectAudit({
      businessName: "=CMD|' /C calc'!A0",
      category: "Salon",
      city: "Jaipur",
      gbpClaimed: false,
      googleRating: 3.8,
      reviewCount: 8,
      repliedReviewPct: 0,
      photoCount: 2,
      postsLast30Days: 0,
      hasWebsite: false,
      hasWhatsappBooking: false,
      hasSocialPresence: false,
    });

    const store = normalizeProspectAuditStore({
      audits: [
        {
          id: "aud_1",
          slug: "cmd-salon",
          businessName: "=CMD|' /C calc'!A0",
          category: "Salon",
          city: "Jaipur",
          status: "SHARED",
          evaluation: evalWeak,
          viewCount: 4,
        },
        {
          id: "aud_2",
          slug: "converted-cafe",
          businessName: "Brew House",
          category: "Cafe",
          city: "Indore",
          status: "CONVERTED",
          evaluation: evalWeak,
          viewCount: 2,
        },
      ],
    });

    const summary = buildProspectAuditSummary(store);
    assert.equal(summary.totalAudits, 2);
    assert.equal(summary.totalViews, 6);
    assert.equal(summary.convertedCount, 1);
    assert.equal(summary.pipelineRetainerPaise, evalWeak.recommendedRetainerPaise);

    const csv = formatProspectAuditsCsv(store.audits);
    assert.ok(csv.includes("'=CMD"));
    assert.ok(!csv.includes(",=CMD"));
  });

  it("renders XSS-escaped white-label PDF HTML honoring hideDepioroBranding", () => {
    const store = normalizeProspectAuditStore({
      audits: [
        {
          id: "aud_xss",
          slug: "xss-test",
          businessName: "<script>alert(1)</script> Bakery",
          category: "Bakery",
          city: "Indore",
          status: "SHARED",
        },
      ],
    });
    const html = renderProspectAuditPdfHtml(store.audits[0]!, {
      brandName: "GrowthPulse Agency",
      tagline: "Local Growth Partners",
      primaryColor: "#0f766e",
      logoUrl: "",
      supportEmail: "hello@growthpulse.in",
      supportPhone: "+919876543210",
      hideDepioroBranding: true,
    });

    assert.ok(!html.includes("<script>alert(1)</script>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(html.includes("GrowthPulse Agency"));
    assert.ok(!html.includes("Powered by DEPIORO AI"));
  });
});
