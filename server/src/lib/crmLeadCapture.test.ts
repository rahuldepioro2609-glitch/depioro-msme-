import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCaptureEmbedSnippets,
  formatCaptureAnalyticsCsv,
  getDefaultCaptureConfig,
  normalizeCaptureConfig,
  normalizeCapturedLeadPayload,
  summarizeCaptureMetrics,
  verifyCaptureWebhookSecret,
} from "./crmLeadCapture.js";

describe("Phase 104 — Multi-Channel Lead Capture Engine", () => {
  it("normalizes captured lead payloads with channel tags, Indian E.164 phone, and UTM tracking", () => {
    const cfg = getDefaultCaptureConfig("dp_cap_testsecret123456");
    const lead = normalizeCapturedLeadPayload(
      {
        channel: "LEAD_ADS",
        name: "  Priya Verma  ",
        phone: "98765 43210",
        email: "PRIYA@EXAMPLE.COM",
        productInterest: "Bridal Makeup Package",
        utmSource: "meta",
        utmCampaign: "Wedding_Season",
        estimatedValuePaise: 2500000,
      },
      cfg,
    );

    assert.equal(lead.source, "SOCIAL");
    assert.equal(lead.phone, "+919876543210");
    assert.equal(lead.email, "priya@example.com");
    assert.ok(lead.tags.includes("lead-ads"));
    assert.ok(lead.tags.includes("utm-wedding_season"));
    assert.match(lead.activityTitle, /Meta \/ Google Lead Ads/);
    assert.match(lead.activityBody, /Bridal Makeup Package/);
  });

  it("verifies capture webhook secrets using constant-time comparison", () => {
    const cfg = normalizeCaptureConfig({ webhookSecret: "dp_cap_supersecret_999" });
    assert.equal(verifyCaptureWebhookSecret(cfg.webhookSecret, "dp_cap_supersecret_999"), true);
    assert.equal(verifyCaptureWebhookSecret(cfg.webhookSecret, "dp_cap_wrongsecret_999"), false);
    assert.equal(verifyCaptureWebhookSecret(cfg.webhookSecret, undefined), false);
  });

  it("computes multi-channel capture metrics and conversion rates", () => {
    const cfg = getDefaultCaptureConfig("dp_cap_testsecret123456");
    const now = new Date("2026-12-17T00:00:00.000Z");
    const summary = summarizeCaptureMetrics(
      [
        {
          id: "l1",
          source: "WHATSAPP",
          status: "WON",
          estimatedValuePaise: 500000,
          tags: ["whatsapp-inbound"],
          createdAt: "2026-12-16T10:00:00.000Z",
        },
        {
          id: "l2",
          source: "WHATSAPP",
          status: "OPEN",
          estimatedValuePaise: 300000,
          tags: ["whatsapp-inbound"],
          createdAt: "2026-12-15T10:00:00.000Z",
        },
        {
          id: "l3",
          source: "GBP",
          status: "OPEN",
          estimatedValuePaise: 200000,
          tags: ["gbp-lead"],
          createdAt: "2026-10-01T10:00:00.000Z",
        },
      ],
      cfg,
      now,
    );

    assert.equal(summary.totalCapturedLeads, 3);
    assert.equal(summary.last30DaysCaptured, 2);
    assert.equal(summary.totalCapturedValuePaise, 1000000);
    assert.equal(summary.overallConversionPct, 33);
    const wa = summary.channels.find((c) => c.channel === "WHATSAPP");
    assert.equal(wa?.totalLeads, 2);
    assert.equal(wa?.wonLeads, 1);
    assert.equal(wa?.conversionRatePct, 50);
  });

  it("generates embed snippets and OWASP formula-safe CSV exports", () => {
    const snippets = buildCaptureEmbedSnippets({
      storeSlug: "indore-sweets",
      businessName: "Indore <Sweets>",
      apiBaseUrl: "http://localhost:4000",
      webUrl: "http://localhost:5173",
      webhookSecret: "dp_cap_testsecret123456",
    });
    assert.ok(snippets.micrositeUrl.includes("/s/indore-sweets?inquire=1"));
    assert.ok(!snippets.htmlFormSnippet.includes("<Sweets>"));

    const cfg = getDefaultCaptureConfig("dp_cap_testsecret123456");
    const summary = summarizeCaptureMetrics([], cfg);
    summary.channels[0].label = "=CMD()";
    const csv = formatCaptureAnalyticsCsv(summary);
    assert.ok(csv.includes("\"'=CMD()\""));
  });
});
