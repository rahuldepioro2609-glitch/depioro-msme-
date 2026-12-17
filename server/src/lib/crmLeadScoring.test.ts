import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateLeadScoreAndNba,
  formatLeadScoringCsv,
  getDefaultScoringConfig,
  normalizeScoringConfig,
  summarizeLeadScoringPortfolio,
} from "./crmLeadScoring.js";

describe("crmLeadScoring (Phase 105)", () => {
  it("normalizes scoring thresholds and clamps invalid values", () => {
    const cfg = normalizeScoringConfig({
      warmThreshold: 50,
      hotThreshold: 40,
      staleDaysThreshold: 0,
      defaultLanguage: "HINDI",
      weights: { dealValue: 999 },
    });
    assert.equal(cfg.warmThreshold, 50);
    assert.ok(cfg.hotThreshold >= 55);
    assert.equal(cfg.staleDaysThreshold, 1);
    assert.equal(cfg.defaultLanguage, "HINDI");
    assert.equal(cfg.weights.dealValue, 45);
  });

  it("scores a high-value hot lead and recommends CALL_NOW with WhatsApp link", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    const cfg = getDefaultScoringConfig();
    const res = evaluateLeadScoreAndNba(
      {
        id: "lead-1",
        name: "Aarav Sharma",
        phone: "+919876543210",
        email: "aarav@example.com",
        company: "Sharma Traders",
        source: "WHATSAPP",
        status: "OPEN",
        estimatedValuePaise: 5_000_000,
        score: 40,
        temperature: "WARM",
        tags: ["vip", "urgent"],
        notes: "Needs 200 festive gift hampers before Friday",
        stageName: "Proposal / Quote",
        winProbability: 75,
        customerId: "cust-1",
        customerBalancePaise: 0,
        activityCount: 4,
        nextFollowUpAt: "2026-12-18T10:00:00Z",
        lastContactedAt: "2026-12-17T08:00:00Z",
        createdAt: "2026-12-15T10:00:00Z",
        updatedAt: "2026-12-17T08:00:00Z",
      },
      cfg,
      "Depioro Mart",
      now,
    );

    assert.ok(res.score >= 85);
    assert.equal(res.temperature, "HOT");
    assert.equal(res.nextBestAction.actionType, "CALL_NOW");
    assert.equal(res.nextBestAction.priority, "CRITICAL");
    assert.ok(res.nextBestAction.waLink?.startsWith("https://wa.me/919876543210?text="));
    assert.equal(res.factors.length, 6);
  });

  it("flags overdue follow-ups and stale deals accurately", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    const cfg = getDefaultScoringConfig();
    const overdue = evaluateLeadScoreAndNba(
      {
        id: "lead-2",
        name: "Meera Joshi",
        phone: "+919811112222",
        email: null,
        company: null,
        source: "GBP",
        status: "OPEN",
        estimatedValuePaise: 500_000,
        score: 50,
        temperature: "WARM",
        tags: [],
        notes: null,
        stageName: "Contacted",
        winProbability: 25,
        customerId: null,
        activityCount: 1,
        nextFollowUpAt: "2026-12-15T10:00:00Z",
        lastContactedAt: "2026-12-10T10:00:00Z",
        createdAt: "2026-12-09T10:00:00Z",
        updatedAt: "2026-12-10T10:00:00Z",
      },
      cfg,
      "Depioro Mart",
      now,
    );

    assert.equal(overdue.isOverdue, true);
    assert.equal(overdue.isStale, true);
    assert.equal(overdue.nextBestAction.actionType, "FOLLOW_UP_OVERDUE");
    assert.equal(overdue.nextBestAction.priority, "CRITICAL");
  });

  it("summarizes portfolio metrics and neutralizes CSV formulas", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    const cfg = getDefaultScoringConfig();
    const lead = evaluateLeadScoreAndNba(
      {
        id: "lead-3",
        name: "=CMD('calc')",
        phone: null,
        email: null,
        company: null,
        source: "MANUAL",
        status: "OPEN",
        estimatedValuePaise: 0,
        score: 30,
        temperature: "COLD",
        tags: [],
        notes: null,
        stageName: "New Inquiry",
        winProbability: 10,
        customerId: null,
        activityCount: 0,
        nextFollowUpAt: null,
        lastContactedAt: null,
        createdAt: "2026-12-17T09:00:00Z",
        updatedAt: "2026-12-17T09:00:00Z",
      },
      cfg,
      "Depioro Mart",
      now,
    );
    const summary = summarizeLeadScoringPortfolio([lead]);
    assert.equal(summary.totalEvaluated, 1);
    assert.equal(summary.openCount, 1);
    const csv = formatLeadScoringCsv([lead]);
    assert.ok(csv.includes('"\'=CMD(\'calc\')"'));
  });
});
