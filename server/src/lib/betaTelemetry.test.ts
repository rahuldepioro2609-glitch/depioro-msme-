import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateBetaCohortHealth } from "./betaTelemetry.js";

describe("betaTelemetry (P198)", () => {
  it("marks a 10-25 business cohort meeting all SLOs as HEALTHY_FOR_GA", () => {
    const result = evaluateBetaCohortHealth({
      enrolledBusinesses: 20,
      activeWeek2Businesses: 14,
      avgActivationPct: 72,
      apiErrorRatePct: 0.3,
      avgCsatScore: 4.5,
      openCriticalBugs: 0,
    });

    assert.equal(result.status, "HEALTHY_FOR_GA");
    assert.equal(result.week2RetentionPct, 70);
    assert.deepEqual(result.blockers, []);
  });

  it("flags under-enrolled cohorts and surfaces failing GA blockers", () => {
    const underEnrolled = evaluateBetaCohortHealth({
      enrolledBusinesses: 5,
      activeWeek2Businesses: 4,
      avgActivationPct: 80,
      apiErrorRatePct: 0.2,
      avgCsatScore: 4.6,
      openCriticalBugs: 0,
    });
    assert.equal(underEnrolled.status, "UNDER_ENROLLED");
    assert.equal(underEnrolled.blockers.length, 1);

    const atRisk = evaluateBetaCohortHealth({
      enrolledBusinesses: 15,
      activeWeek2Businesses: 6,
      avgActivationPct: 48,
      apiErrorRatePct: 2.1,
      avgCsatScore: 3.9,
      openCriticalBugs: 2,
    });
    assert.equal(atRisk.status, "AT_RISK");
    assert.equal(atRisk.blockers.length, 5);
  });
});
