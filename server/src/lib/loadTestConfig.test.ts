import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_LOAD_SLO,
  LOAD_SCENARIOS,
  computePercentile,
  evaluateLoadTestSummary,
  generateK6ThresholdsSnippet,
} from "./loadTestConfig.js";

describe("loadTestConfig (P179)", () => {
  it("computes accurate latency percentiles and handles empty input", () => {
    assert.equal(computePercentile([], 95), 0);
    const samples = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    assert.equal(computePercentile(samples, 50), 50);
    assert.equal(computePercentile(samples, 95), 100);
    assert.equal(computePercentile(samples, 99), 100);
  });

  it("defines valid smoke, load, stress, and spike scenarios", () => {
    for (const key of ["smoke", "load", "stress", "spike"] as const) {
      const spec = LOAD_SCENARIOS[key];
      assert.ok(spec.stages.length >= 1);
      assert.ok(spec.maxVus > 0);
      assert.ok(spec.endpoints.length >= 1);
      for (const ep of spec.endpoints) {
        assert.ok(ep.startsWith("/api/"), `expected /api/ route, got ${ep}`);
      }
    }
    assert.ok(LOAD_SCENARIOS.spike.maxVus >= LOAD_SCENARIOS.stress.maxVus);
    assert.ok(LOAD_SCENARIOS.stress.maxVus > LOAD_SCENARIOS.load.maxVus);
  });

  it("grades healthy and failing load test summaries against SLO thresholds", () => {
    const passing = evaluateLoadTestSummary({
      totalRequests: 1200,
      failedRequests: 0,
      durationSeconds: 30,
      latenciesMs: [40, 60, 85, 110, 140, 180],
    });
    assert.equal(passing.passed, true);
    assert.equal(passing.grade, "A");
    assert.equal(passing.violations.length, 0);
    assert.equal(passing.rps, 40);

    const failing = evaluateLoadTestSummary({
      totalRequests: 200,
      failedRequests: 12,
      durationSeconds: 20,
      latenciesMs: [120, 250, 550, 1100],
    });
    assert.equal(failing.passed, false);
    assert.equal(failing.grade, "D");
    assert.ok(failing.violations.length >= 3);
  });

  it("serializes valid k6 threshold JSON from SLO defaults", () => {
    const raw = generateK6ThresholdsSnippet(DEFAULT_LOAD_SLO);
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    assert.deepEqual(parsed.http_req_duration, ["p(95)<400", "p(99)<900"]);
    assert.deepEqual(parsed.http_req_failed, ["rate<0.01"]);
  });
});
