import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStudioExecutiveReport,
  formatStudioReportCsv,
  formatStudioReportMarkdown,
  renderStudioReportPrintHtml,
} from "./contentAnalytics.js";
import { deriveStarterBrandDna } from "./contentBrandDna.js";
import type { ApprovalQueueSummary } from "./contentApproval.js";

const now = new Date("2026-12-15T10:00:00.000Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

const baseBiz = { name: "Shree Ganesh Sweets", city: "Indore", category: "Sweet Shop" };
const brandDna = deriveStarterBrandDna(baseBiz);

const cleanApprovalSummary: ApprovalQueueSummary = {
  total: 6,
  counts: { DRAFT: 1, IN_REVIEW: 1, CHANGES_REQUESTED: 0, APPROVED: 2, SCHEDULED: 1, PUBLISHED: 1 },
  overdueReviewCount: 0,
  approvalRatePct: 100,
  items: [],
};

test("buildStudioExecutiveReport aggregates cross-channel output, mix, and velocity accurately", () => {
  const report = buildStudioExecutiveReport({
    business: baseBiz,
    windowDays: 30,
    now,
    socialPosts: [
      { id: "s1", kind: "FESTIVAL", language: "hinglish", caption: "Diwali sweets fresh in Indore!", hashtags: ["#Indore", "#ShreeGaneshSweets"], status: "PUBLISHED", channels: ["INSTAGRAM"], aiGenerated: true, createdAt: daysAgo(2), publishedAt: daysAgo(2) },
      { id: "s2", kind: "PRODUCT", language: "hindi", caption: "Kaju katli special pack in Indore", hashtags: ["#Indore"], status: "PUBLISHED", channels: ["FACEBOOK"], aiGenerated: true, createdAt: daysAgo(5), publishedAt: daysAgo(5) },
      { id: "s3", kind: "OFFER", language: "english", caption: "Flat 10% off festive combo", hashtags: ["#Indore"], status: "PUBLISHED", channels: ["INSTAGRAM"], aiGenerated: false, createdAt: daysAgo(10), publishedAt: daysAgo(10) },
      { id: "s4", kind: "TIP", language: "hinglish", caption: "How to store mithai fresh", hashtags: ["#Indore"], status: "SCHEDULED", channels: ["INSTAGRAM"], aiGenerated: true, createdAt: daysAgo(12) },
      // Outside 30-day window — must be excluded
      { id: "s-old", kind: "OTHER", language: "english", caption: "Old post", hashtags: [], status: "PUBLISHED", channels: ["FACEBOOK"], aiGenerated: true, createdAt: daysAgo(45), publishedAt: daysAgo(45) },
    ],
    googlePosts: [
      { id: "g1", status: "POSTED", topicType: "STANDARD", createdAt: daysAgo(3), postedAt: daysAgo(3) },
      { id: "g2", status: "POSTED", topicType: "OFFER", createdAt: daysAgo(8), postedAt: daysAgo(8) },
      { id: "g3", status: "SCHEDULED", topicType: "STANDARD", createdAt: daysAgo(1) },
    ],
    whatsappCampaigns: [
      { id: "w1", status: "SENT", sentCount: 240, failedCount: 4, createdAt: daysAgo(4), sentAt: daysAgo(4) },
      { id: "w2", status: "DRAFT", sentCount: 0, failedCount: 0, createdAt: daysAgo(1) },
    ],
    auditEvents: [
      { action: "POSTER_STUDIO_EXPORTED", createdAt: daysAgo(2) },
      { action: "CONTENT_REPURPOSED_SAVED", createdAt: daysAgo(6) },
    ],
    brandDna,
    brandCompleteness: { score: 90, grade: "A" },
    approvalSummary: cleanApprovalSummary,
  });

  assert.equal(report.totals.totalAssetsCreated, 9);
  assert.equal(report.totals.totalPublished, 6);
  assert.equal(report.totals.totalScheduled, 2);
  assert.equal(report.totals.publishSuccessRatePct, 100);
  assert.equal(report.channels.whatsapp.messagesDelivered, 240);
  assert.equal(report.pillarMix.length, 4);
  assert.equal(report.languageMix.length, 3);
  assert.equal(report.weeklyVelocity.length, 4);
  assert.equal(report.studioActivity.totalEvents, 2);
});

test("buildStudioExecutiveReport differentiates healthy multi-channel vs sparse overdue workspace", () => {
  const strong = buildStudioExecutiveReport({
    business: baseBiz,
    windowDays: 30,
    now,
    socialPosts: Array.from({ length: 10 }, (_, i) => ({
      id: `p${i}`,
      kind: ["FESTIVAL", "OFFER", "PRODUCT", "TIP"][i % 4],
      language: "hinglish",
      caption: `Fresh mithai at ${baseBiz.name} Indore — visit today!`,
      hashtags: brandDna.brandHashtags,
      status: "PUBLISHED",
      channels: ["INSTAGRAM"],
      aiGenerated: true,
      createdAt: daysAgo(i * 2 + 1),
      publishedAt: daysAgo(i * 2 + 1),
    })),
    googlePosts: [
      { id: "g1", status: "POSTED", topicType: "STANDARD", createdAt: daysAgo(3), postedAt: daysAgo(3) },
      { id: "g2", status: "POSTED", topicType: "OFFER", createdAt: daysAgo(9), postedAt: daysAgo(9) },
    ],
    whatsappCampaigns: [{ id: "w1", status: "SENT", sentCount: 150, failedCount: 0, createdAt: daysAgo(5), sentAt: daysAgo(5) }],
    auditEvents: [],
    brandDna,
    brandCompleteness: { score: 95, grade: "A" },
    approvalSummary: cleanApprovalSummary,
  });

  const weak = buildStudioExecutiveReport({
    business: baseBiz,
    windowDays: 30,
    now,
    socialPosts: [{ id: "f1", kind: "OTHER", language: "english", caption: "Hi", hashtags: [], status: "FAILED", channels: ["INSTAGRAM"], aiGenerated: false, createdAt: daysAgo(2) }],
    googlePosts: [],
    whatsappCampaigns: [],
    auditEvents: [],
    brandDna,
    brandCompleteness: { score: 30, grade: "D" },
    approvalSummary: { ...cleanApprovalSummary, overdueReviewCount: 4 },
  });

  assert.ok(strong.health.score >= 85, `Expected strong score >= 85, got ${strong.health.score}`);
  assert.equal(strong.health.grade, "A");
  assert.ok(weak.health.score < 40, `Expected weak score < 40, got ${weak.health.score}`);
  assert.equal(weak.health.grade, "D");
  assert.ok(weak.recommendations.some((r) => r.includes("overdue")));
  assert.ok(weak.recommendations.some((r) => r.includes("Google Business Profile")));
});

test("formatStudioReportCsv prevents formula injection and formatStudioReportMarkdown includes agency branding", () => {
  const report = buildStudioExecutiveReport({
    business: { name: "=HYPERLINK(\"bad\") Shop", city: "Indore", category: "Retail" },
    windowDays: 7,
    now,
    socialPosts: [],
    googlePosts: [],
    whatsappCampaigns: [],
    auditEvents: [],
    brandDna,
    brandCompleteness: { score: 60, grade: "C" },
    approvalSummary: cleanApprovalSummary,
  });

  const csv = formatStudioReportCsv(report);
  assert.ok(csv.includes(`"'=HYPERLINK(""bad"") Shop"`), "Formula-like business name must be prefixed with apostrophe");
  const md = formatStudioReportMarkdown(report, { agencyName: "Apex Growth Agency", preparedFor: "Owner Ji", notes: "Scale reels next month." });
  assert.ok(md.includes("Apex Growth Agency"));
  assert.ok(md.includes("Owner Ji"));
  assert.ok(md.includes("Scale reels next month."));
});

test("renderStudioReportPrintHtml escapes HTML/XSS payloads and applies safe accent color", () => {
  const report = buildStudioExecutiveReport({
    business: { name: "<script>alert(1)</script> Bakery", city: "Indore", category: "Bakery" },
    windowDays: 30,
    now,
    socialPosts: [],
    googlePosts: [],
    whatsappCampaigns: [],
    auditEvents: [],
    brandDna,
    brandCompleteness: { score: 75, grade: "B" },
    approvalSummary: cleanApprovalSummary,
  });

  const html = renderStudioReportPrintHtml(report, {
    agencyName: "<b>Malwa Digital</b>",
    preparedFor: "Client <img src=x>",
    accentColor: "red;background:url(evil)",
    notes: "Keep <script>out</script> safe.",
  });

  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt; Bakery"));
  assert.ok(html.includes("&lt;b&gt;Malwa Digital&lt;/b&gt;"));
  assert.ok(html.includes("background: #7657F6"), "Invalid accent color should fall back to safe hex");
});
