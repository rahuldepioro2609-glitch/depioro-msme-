import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCommunicationAnalyticsReport } from "./communicationAnalytics.js";
import {
  buildCommExecutiveReport,
  formatCommExecutiveReportMarkdown,
  normalizeCommReportBranding,
  renderCommExecutiveReportHtml,
} from "./communicationExecutiveReport.js";

function sampleAnalytics() {
  const now = new Date("2026-12-15T12:00:00.000Z");
  return buildCommunicationAnalyticsReport({
    days: 30,
    now,
    messages: [
      { channel: "WHATSAPP", kind: "CAMPAIGN", status: "SENT", to: "+919876543210", campaignId: "c1", automated: false, createdAt: new Date("2026-12-10T10:00:00.000Z") },
      { channel: "WHATSAPP", kind: "CAMPAIGN", status: "SENT", to: "+919876543211", campaignId: "c1", automated: false, createdAt: new Date("2026-12-10T10:05:00.000Z") },
      { channel: "WHATSAPP", kind: "INBOUND", status: "RECEIVED", to: "+919876543210", campaignId: null, automated: false, createdAt: new Date("2026-12-10T11:00:00.000Z") },
      { channel: "SMS", kind: "FALLBACK_TEST", status: "SENT", to: "+919876543212", campaignId: null, automated: true, createdAt: new Date("2026-12-11T09:00:00.000Z") },
    ],
    campaigns: [
      { id: "c1", name: "Winter Sale", channel: "WHATSAPP", status: "SENT", sentCount: 2, failedCount: 0, sentAt: new Date("2026-12-10T10:00:00.000Z"), createdAt: new Date("2026-12-10T09:00:00.000Z") },
    ],
    orders: [
      { id: "o1", customerPhone: "+919876543210", total: 250_000, status: "COMPLETED", createdAt: new Date("2026-12-11T12:00:00.000Z") },
    ],
  });
}

describe("Phase 99 — Executive Communication Report & White-Label Export", () => {
  it("computes weighted 5-pillar score, grade, highlights, and risks accurately", () => {
    const strong = buildCommExecutiveReport({
      businessName: "Shree Laxmi Sweets",
      city: "Indore",
      windowDays: 30,
      connectionState: "CONNECTED",
      tokenEncrypted: true,
      webhookScore: 100,
      approvedTemplatesCount: 4,
      totalTemplatesCount: 4,
      inboxTotalThreads: 10,
      inboxOpenThreads: 1,
      inboxRepliedThreads: 9,
      inboxActive24hWindows: 3,
      complianceScore: 95,
      optOutCount: 2,
      chatbotEnabled: true,
      activeChatbotFlows: 4,
      activeTransactionalTriggers: 5,
      fallbackEnabled: true,
      fallbackMode: "RELIABILITY_FIRST",
      commerceReadinessScore: 90,
      commerceUpiConfigured: true,
      analytics: sampleAnalytics(),
      generatedAt: new Date("2026-12-15T12:00:00.000Z"),
    });

    assert.equal(strong.pillars.length, 5);
    assert.ok(strong.overallScore >= 85);
    assert.ok(["A+", "A"].includes(strong.grade));
    assert.ok(strong.highlights.length >= 3);
    assert.equal(strong.risks.length, 0);

    const weak = buildCommExecutiveReport({
      businessName: "Starter Shop",
      city: null,
      windowDays: 30,
      connectionState: "UNCONFIGURED",
      tokenEncrypted: false,
      webhookScore: 0,
      approvedTemplatesCount: 0,
      totalTemplatesCount: 0,
      inboxTotalThreads: 5,
      inboxOpenThreads: 5,
      inboxRepliedThreads: 0,
      inboxActive24hWindows: 0,
      complianceScore: 40,
      optOutCount: 0,
      chatbotEnabled: false,
      activeChatbotFlows: 0,
      activeTransactionalTriggers: 0,
      fallbackEnabled: false,
      fallbackMode: "RELIABILITY_FIRST",
      commerceReadinessScore: 20,
      commerceUpiConfigured: false,
      analytics: buildCommunicationAnalyticsReport({ days: 30, messages: [], campaigns: [], orders: [] }),
    });

    assert.ok(weak.overallScore < 50);
    assert.equal(weak.grade, "D");
    assert.ok(weak.risks.length >= 2);
    assert.ok(weak.nextActions.length >= 3);
  });

  it("sanitizes white-label branding inputs and rejects invalid hex colors", () => {
    const clean = normalizeCommReportBranding({
      agencyName: "  Indore Growth Partners  ",
      accentColor: "#2563EB",
      executiveNote: "Great WhatsApp ROI this month.",
      hideDepioroBranding: true,
    });
    assert.equal(clean.agencyName, "Indore Growth Partners");
    assert.equal(clean.accentColor, "#2563EB");
    assert.equal(clean.hideDepioroBranding, true);

    const fallback = normalizeCommReportBranding({
      agencyName: "",
      accentColor: "javascript:alert(1)",
      executiveNote: "x".repeat(600),
      hideDepioroBranding: false,
    });
    assert.equal(fallback.agencyName, "DEPIORO AI");
    assert.equal(fallback.accentColor, "#128C7E");
    assert.equal(fallback.executiveNote.length, 400);
  });

  it("renders XSS-escaped print/PDF HTML with SVG ring and white-label footer", () => {
    const report = buildCommExecutiveReport({
      businessName: "<script>alert('xss')</script> & Sons",
      city: "Indore",
      windowDays: 30,
      connectionState: "MOCK_READY",
      tokenEncrypted: true,
      webhookScore: 80,
      approvedTemplatesCount: 2,
      totalTemplatesCount: 3,
      inboxTotalThreads: 4,
      inboxOpenThreads: 1,
      inboxRepliedThreads: 3,
      inboxActive24hWindows: 2,
      complianceScore: 90,
      optOutCount: 1,
      chatbotEnabled: true,
      activeChatbotFlows: 2,
      activeTransactionalTriggers: 3,
      fallbackEnabled: true,
      fallbackMode: "COST_OPTIMIZED",
      commerceReadinessScore: 80,
      commerceUpiConfigured: true,
      analytics: sampleAnalytics(),
      branding: {
        agencyName: "<img src=x onerror=alert(1)> Agency",
        accentColor: "#7657F6",
        executiveNote: 'Note with "quotes" & <b>tags</b>',
        hideDepioroBranding: true,
      },
    });

    const html = renderCommExecutiveReportHtml(report);
    assert.ok(!html.includes("<script>alert"));
    assert.ok(!html.includes("<img src=x"));
    assert.ok(html.includes("&lt;script&gt;alert"));
    assert.ok(html.includes("@media print"));
    assert.ok(html.includes("Confidential Client Report"));
    assert.ok(!html.includes("Powered by DEPIORO AI"));
    assert.ok(html.includes("<svg"));
  });

  it("exports structured Markdown with KPIs, 5-pillar scorecard, and highlights", () => {
    const report = buildCommExecutiveReport({
      businessName: "Rajwada Textiles",
      city: "Indore",
      windowDays: 7,
      connectionState: "CONNECTED",
      tokenEncrypted: true,
      webhookScore: 100,
      approvedTemplatesCount: 3,
      totalTemplatesCount: 3,
      inboxTotalThreads: 5,
      inboxOpenThreads: 0,
      inboxRepliedThreads: 5,
      inboxActive24hWindows: 2,
      complianceScore: 95,
      optOutCount: 0,
      chatbotEnabled: true,
      activeChatbotFlows: 3,
      activeTransactionalTriggers: 4,
      fallbackEnabled: true,
      fallbackMode: "RELIABILITY_FIRST",
      commerceReadinessScore: 85,
      commerceUpiConfigured: true,
      analytics: sampleAnalytics(),
      branding: { agencyName: "Malwa Digital", executiveNote: "Strong festive week." },
    });

    const md = formatCommExecutiveReportMarkdown(report);
    assert.ok(md.includes("# Rajwada Textiles — Executive Communication Report (7d)"));
    assert.ok(md.includes("Prepared by **Malwa Digital**"));
    assert.ok(md.includes("## 5-Pillar Scorecard"));
    assert.ok(md.includes("₹2,500"));
  });
});
