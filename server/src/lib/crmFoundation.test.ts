import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeInitialLeadScore,
  DEFAULT_CRM_STAGES,
  formatCrmLeadsCsv,
  normalizeCrmPhone,
  normalizeCrmTags,
  resolveLeadStatusFromStage,
  STARTER_CRM_TAGS,
  summarizeCrmPipeline,
} from "./crmFoundation.js";

describe("Phase 101 — CRM Data Model & Core Foundation", () => {
  it("provides a 7-stage MSME pipeline and starter tags with valid probabilities", () => {
    assert.equal(DEFAULT_CRM_STAGES.length, 7);
    assert.equal(DEFAULT_CRM_STAGES[0].slug, "new-inquiry");
    assert.equal(DEFAULT_CRM_STAGES[5].isWon, true);
    assert.equal(DEFAULT_CRM_STAGES[5].winProbability, 100);
    assert.equal(DEFAULT_CRM_STAGES[6].isLost, true);
    assert.equal(DEFAULT_CRM_STAGES[6].winProbability, 0);
    assert.ok(STARTER_CRM_TAGS.length >= 5);
  });

  it("normalizes Indian phone numbers, deduplicates tags, and scores leads deterministically", () => {
    assert.equal(normalizeCrmPhone("9876543210"), "+919876543210");
    assert.equal(normalizeCrmPhone("91 98765-43210"), "+919876543210");
    assert.equal(normalizeCrmPhone("123"), null);

    const tags = normalizeCrmTags(["  VIP ", "vip", "Wholesale Buyer", "  "]);
    assert.deepEqual(tags, ["vip", "wholesale-buyer"]);

    const hot = computeInitialLeadScore({
      phone: "+919876543210",
      email: "buyer@example.com",
      company: "Indore Traders",
      estimatedValuePaise: 5_000_000,
      source: "WHATSAPP",
      tags: ["vip", "urgent"],
      notes: "Needs 200 units before Friday",
    });
    assert.ok(hot.score >= 70);
    assert.equal(hot.temperature, "HOT");

    const cold = computeInitialLeadScore({ source: "MANUAL" });
    assert.equal(cold.temperature, "COLD");
    assert.equal(resolveLeadStatusFromStage({ isWon: true, isLost: false }), "WON");
    assert.equal(resolveLeadStatusFromStage({ isWon: false, isLost: true }), "LOST");
    assert.equal(resolveLeadStatusFromStage({ isWon: false, isLost: false }), "OPEN");
  });

  it("computes open pipeline value, weighted forecast, win rate, and per-stage breakdown", () => {
    const stages = DEFAULT_CRM_STAGES.map((s, idx) => ({ id: `st-${idx + 1}`, ...s }));
    const summary = summarizeCrmPipeline(stages, [
      { id: "l1", stageId: "st-1", status: "OPEN", temperature: "WARM", estimatedValuePaise: 100_000, score: 50 }, // 10% = 10,000
      { id: "l2", stageId: "st-4", status: "OPEN", temperature: "HOT", estimatedValuePaise: 200_000, score: 80 }, // 75% = 150,000
      { id: "l3", stageId: "st-6", status: "WON", temperature: "HOT", estimatedValuePaise: 500_000, score: 95 },
      { id: "l4", stageId: "st-7", status: "LOST", temperature: "COLD", estimatedValuePaise: 100_000, score: 25 },
    ]);

    assert.equal(summary.totalLeads, 4);
    assert.equal(summary.openLeads, 2);
    assert.equal(summary.wonLeads, 1);
    assert.equal(summary.lostLeads, 1);
    assert.equal(summary.hotLeads, 2);
    assert.equal(summary.openPipelineValuePaise, 300_000);
    assert.equal(summary.weightedForecastPaise, 160_000);
    assert.equal(summary.wonValuePaise, 500_000);
    assert.equal(summary.winRatePct, 50);
    assert.equal(summary.avgLeadScore, 63);
  });

  it("neutralizes OWASP CSV formula injection in lead exports", () => {
    const csv = formatCrmLeadsCsv([
      {
        name: "=CMD|' /C calc'!A0",
        phone: "+919876543210",
        email: "+malicious@example.com",
        company: "-Evil Corp",
        stageName: "New Inquiry",
        status: "OPEN",
        temperature: "HOT",
        score: 85,
        estimatedValuePaise: 150_000,
        source: "WHATSAPP",
        tags: ["vip"],
        createdAt: "2026-12-16T10:00:00.000Z",
      },
    ]);
    assert.ok(csv.includes("\"'=CMD|' /C calc'!A0\""));
    assert.ok(csv.includes("\"'+malicious@example.com\""));
    assert.ok(csv.includes("\"'-Evil Corp\""));
    assert.ok(csv.includes("\"1500.00\""));
  });
});
