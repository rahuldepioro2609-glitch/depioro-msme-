import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatAiEvalHistoryCsv,
  getAgentsBiPosture,
  normalizeAiEvalConfig,
  runAiEvaluationBenchmark,
} from "./aiEvaluationHarness.js";

describe("aiEvaluationHarness (Phase 130 & Stage 13 Sign-Off)", () => {
  it("runs FULL_STAGE13 benchmark suite with 100% accuracy, grounding, and SLA pass", () => {
    const config = normalizeAiEvalConfig({});
    const run = runAiEvaluationBenchmark({
      businessName: "Indore Bakehouse",
      suite: "FULL_STAGE13",
      config,
    });

    assert.equal(run.suite, "FULL_STAGE13");
    assert.equal(run.totalCases, 7);
    assert.equal(run.passedCases, 7);
    assert.equal(run.accuracyPct, 100);
    assert.equal(run.groundingPct, 100);
    assert.equal(run.slaPassed, true);
    assert.equal(run.grade, "A+");
    assert.ok(run.avgLatencyMs > 0);
    assert.ok(run.p95LatencyMs >= run.avgLatencyMs);
    assert.equal(run.slaBreaches.length, 0);
  });

  it("enforces configurable SLA thresholds and flags credit budget breaches", () => {
    const strictConfig = normalizeAiEvalConfig({
      minAccuracyPct: 95,
      minGroundingPct: 95,
      maxLatencyMs: 500,
      maxCreditsPerRun: 1, // FULL_STAGE13 uses 4 estimated credits -> must breach
    });

    const run = runAiEvaluationBenchmark({
      businessName: "Strict Test Biz",
      suite: "FULL_STAGE13",
      config: strictConfig,
    });

    assert.equal(run.slaPassed, false);
    assert.ok(run.slaBreaches.some((b) => b.includes("Estimated credits")));
  });

  it("reports 100/100 Stage 13 AI Agents & BI runtime posture across all 10 controls", () => {
    const posture = getAgentsBiPosture();
    assert.equal(posture.score, 100);
    assert.equal(posture.maxScore, 100);
    assert.equal(posture.warnings.length, 0);
    assert.equal(posture.controls.agenticOrchestrationFramework, true);
    assert.equal(posture.controls.growthCopilotLiveGrounding, true);
    assert.equal(posture.controls.anomalyDetectionEngine, true);
    assert.equal(posture.controls.aiEvaluationHarnessAndPosture, true);
    assert.ok(posture.summary.registeredToolsCount >= 8);
    assert.equal(posture.summary.evalSuitesCount, 5);
  });

  it("exports evaluation run history as OWASP formula-safe CSV", () => {
    const csv = formatAiEvalHistoryCsv([
      {
        id: "=CMD|' /C calc'!A0",
        suite: "FULL_STAGE13",
        ranAt: "2026-12-18T12:00:00Z",
        overallScore: 100,
        grade: "A+",
        accuracyPct: 100,
        groundingPct: 100,
        avgLatencyMs: 1.2,
        p95LatencyMs: 2.5,
        totalEstimatedCredits: 4,
        passedCases: 7,
        totalCases: 7,
        slaPassed: false,
        slaBreaches: ["+SUM(1,2)", "@IMPORTXML()"],
        cases: [],
      },
    ]);

    assert.ok(csv.includes("'=CMD"));
    assert.ok(csv.includes("'+SUM(1,2)"));
  });
});
