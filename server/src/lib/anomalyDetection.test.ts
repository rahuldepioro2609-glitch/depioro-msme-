import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeAnomalySummary,
  evaluateWorkspaceAnomalies,
  formatAnomaliesCsv,
  normalizeAnomalyConfig,
  type AnomalyAlert,
} from "./anomalyDetection.js";

describe("Phase 129: anomalyDetection", () => {
  it("normalizes anomaly config with clamped thresholds and defaults", () => {
    const cfg = normalizeAnomalyConfig({
      sensitivity: "INVALID",
      creditBurnSpikeMultiplier: 99,
      lowCreditWarningThreshold: 1,
    });
    assert.equal(cfg.enabled, true);
    assert.equal(cfg.sensitivity, "BALANCED");
    assert.equal(cfg.creditBurnSpikeMultiplier, 5);
    assert.equal(cfg.lowCreditWarningThreshold, 5);
  });

  it("detects revenue drop, negative review spike, credit burn spike, low runway & message failures", () => {
    const cfg = normalizeAnomalyConfig({ sensitivity: "BALANCED", creditBurnSpikeMultiplier: 2.0 });
    const evalRes = evaluateWorkspaceAnomalies(
      {
        businessName: "Indore Sweets",
        revenueLast7dPaise: 200_000,
        revenueBaselineWeeklyPaise: 600_000, // -67% drop -> CRITICAL
        ordersLast7d: 5,
        ordersBaselineWeekly: 18,
        leadsLast7d: 2,
        leadsBaselineWeekly: 10, // -80% drop -> HIGH
        lowStarReviewsLast7d: 3, // CRITICAL
        avgRatingLast7d: 2.3,
        avgRatingHistorical: 4.6,
        aiCreditsBalance: 8, // low runway
        creditsBurnedLast7d: 35,
        creditsBurnedBaselineWeekly: 10, // 3.5x spike -> CRITICAL
        messagesSentLast7d: 6,
        messagesFailedLast7d: 4, // 40% failure -> CRITICAL
        now: new Date("2026-12-18T12:00:00.000Z"),
      },
      cfg,
    );

    const categories = new Set(evalRes.candidates.map((c) => c.category));
    assert.ok(categories.has("TRAFFIC_REVENUE"));
    assert.ok(categories.has("LEAD_DROP"));
    assert.ok(categories.has("REVIEW_SENTIMENT"));
    assert.ok(categories.has("CREDIT_BURN"));
    assert.ok(categories.has("MESSAGE_FAILURE"));
    assert.equal(evalRes.messageFailureRatePct, 40);
    assert.equal(evalRes.creditRunwayDays, 1);
    assert.ok(evalRes.stabilityScore < 50);
    assert.equal(evalRes.grade, "D");
  });

  it("scores 100 (A+) when all workspace signals are healthy", () => {
    const cfg = normalizeAnomalyConfig({ sensitivity: "BALANCED" });
    const evalRes = evaluateWorkspaceAnomalies(
      {
        businessName: "Indore Sweets",
        revenueLast7dPaise: 650_000,
        revenueBaselineWeeklyPaise: 600_000,
        ordersLast7d: 20,
        ordersBaselineWeekly: 18,
        leadsLast7d: 12,
        leadsBaselineWeekly: 10,
        lowStarReviewsLast7d: 0,
        avgRatingLast7d: 4.8,
        avgRatingHistorical: 4.7,
        aiCreditsBalance: 120,
        creditsBurnedLast7d: 12,
        creditsBurnedBaselineWeekly: 10,
        messagesSentLast7d: 25,
        messagesFailedLast7d: 0,
      },
      cfg,
    );

    assert.equal(evalRes.candidates.length, 0);
    assert.equal(evalRes.stabilityScore, 100);
    assert.equal(evalRes.grade, "A+");
  });

  it("computes anomaly summary and neutralizes OWASP CSV formulas", () => {
    const alerts: AnomalyAlert[] = [
      {
        id: "anm_1",
        fingerprint: "CREDIT_BURN:2026-12-18",
        category: "CREDIT_BURN",
        severity: "CRITICAL",
        title: "=HYPERLINK(\"bad\",\"Burn Spike\")",
        evidence: "+3x burn",
        observedValue: "30",
        baselineValue: "10",
        recommendedAction: "Check runs",
        status: "OPEN",
        createdAt: "2026-12-18T10:00:00.000Z",
        updatedAt: "2026-12-18T10:00:00.000Z",
      },
    ];
    const cfg = normalizeAnomalyConfig({ alerts });
    const summary = computeAnomalySummary(cfg, 78);
    assert.equal(summary.openAlerts, 1);
    assert.equal(summary.criticalOpen, 1);
    assert.equal(summary.grade, "B");

    const csv = formatAnomaliesCsv(alerts);
    assert.ok(csv.includes(`"'=HYPERLINK(`));
    assert.ok(csv.includes(`"'+3x burn"`));
  });
});
