import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeConversionFunnel } from "./conversionFunnel.js";

describe("conversionFunnel (P199)", () => {
  it("reports zero bottlenecks when all conversion stages meet target", () => {
    const report = analyzeConversionFunnel({
      visits: 1000,
      signups: 100,
      onboarded: 75,
      activated: 50,
      paid: 8,
    });

    assert.equal(report.overallVisitToPaidPct, 0.8);
    assert.equal(report.biggestDropOffKey, null);
    assert.deepEqual(report.recommendations, []);
  });

  it("identifies the largest percentage gap below target and returns tuning actions", () => {
    const report = analyzeConversionFunnel({
      visits: 1000,
      signups: 90,
      onboarded: 40,
      activated: 28,
      paid: 3,
    });

    assert.equal(report.biggestDropOffKey, "signupToOnboardPct");
    assert.ok(report.recommendations.length >= 2);
  });
});
