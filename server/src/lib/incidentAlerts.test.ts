import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateSloAlerts } from "./incidentAlerts.js";

describe("incidentAlerts (P195)", () => {
  it("returns zero alerts when all production SLOs are healthy", () => {
    const alerts = evaluateSloAlerts({
      healthOk: true,
      errorRate5xx: 0.002,
      p95LatencyMs: 180,
      deadLetterCount: 0,
      webhookFailureRate: 0.01,
    });
    assert.equal(alerts.length, 0);
  });

  it("classifies SEV1 outages/5xx spikes and SEV2 latency/worker/webhook breaches accurately", () => {
    const alerts = evaluateSloAlerts({
      healthOk: false,
      errorRate5xx: 0.03,
      p95LatencyMs: 650,
      deadLetterCount: 8,
      webhookFailureRate: 0.12,
    });
    assert.equal(alerts.length, 5);
    assert.equal(alerts.filter((a) => a.severity === "SEV1").length, 2);
    assert.equal(alerts.filter((a) => a.severity === "SEV2").length, 3);
  });
});
