import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeOpsHealthOverallStatus,
  evaluateIntegrationHealth,
  evaluateQueueHealth,
  evaluateWebhookDeliveryHealth,
  formatOpsHealthCsv,
  normalizeOpsHealthWindow,
} from "./adminOpsHealth.js";

describe("adminOpsHealth", () => {
  it("classifies queue health across healthy, degraded, and critical dead-letter thresholds", () => {
    assert.equal(normalizeOpsHealthWindow(168), 168);
    assert.equal(normalizeOpsHealthWindow(999), 24);

    const healthy = evaluateQueueHealth({
      backend: "memory",
      completed: 100,
      skippedLocked: 2,
      failed: 0,
      deadLetterCount: 0,
      recentDeadLetters: [],
    });
    assert.equal(healthy.status, "HEALTHY");
    assert.equal(healthy.failureRatePct, 0);

    const degraded = evaluateQueueHealth({
      backend: "redis",
      completed: 90,
      skippedLocked: 0,
      failed: 2,
      deadLetterCount: 1,
      recentDeadLetters: [{ jobName: "publish_social", failedAt: "2026-12-20T00:00:00Z", attempts: 3, error: "timeout" }],
    });
    assert.equal(degraded.status, "DEGRADED");

    const critical = evaluateQueueHealth({
      backend: "redis",
      completed: 10,
      skippedLocked: 0,
      failed: 10,
      deadLetterCount: 5,
      recentDeadLetters: [],
    });
    assert.equal(critical.status, "CRITICAL");
  });

  it("evaluates webhook delivery success rate and average latency", () => {
    const summary = evaluateWebhookDeliveryHealth({
      paymentEventsCount: 12,
      deliveries: [
        { id: "d1", event: "order.created", ok: true, statusCode: 200, durationMs: 120, error: null, createdAt: new Date() },
        { id: "d2", event: "order.created", ok: true, statusCode: 200, durationMs: 180, error: null, createdAt: new Date() },
        { id: "d3", event: "lead.created", ok: false, statusCode: 500, durationMs: 300, error: "500 err", createdAt: new Date() },
      ],
    });

    assert.equal(summary.totalDeliveries, 3);
    assert.equal(summary.succeeded, 2);
    assert.equal(summary.failed, 1);
    assert.equal(summary.successRatePct, 66.7);
    assert.equal(summary.avgDurationMs, 200);
    assert.equal(summary.status, "CRITICAL");
  });

  it("scores integration health and computes worst-case overall status", () => {
    const intHealth = evaluateIntegrationHealth([
      { key: "ai", name: "AI", configured: true, detail: "ok", critical: true },
      { key: "db", name: "DB", configured: true, detail: "ok", critical: true },
      { key: "wa", name: "WhatsApp", configured: false, detail: "mock" },
      { key: "mail", name: "Email", configured: true, detail: "ok" },
    ]);
    assert.equal(intHealth.score, 75);
    assert.equal(intHealth.status, "HEALTHY");

    assert.equal(computeOpsHealthOverallStatus(["HEALTHY", "DEGRADED"]), "DEGRADED");
    assert.equal(computeOpsHealthOverallStatus(["HEALTHY", "CRITICAL", "DEGRADED"]), "CRITICAL");
  });

  it("neutralizes OWASP CSV formula injection in dead-letter export", () => {
    const csv = formatOpsHealthCsv({
      windowHours: 24,
      generatedAt: "2026-12-20T00:00:00.000Z",
      overallStatus: "DEGRADED",
      queue: evaluateQueueHealth({
        backend: "memory",
        completed: 5,
        skippedLocked: 0,
        failed: 1,
        deadLetterCount: 1,
        recentDeadLetters: [{ jobName: "sync", failedAt: "2026-12-20T00:00:00Z", attempts: 3, error: "=CMD|' /C calc'!A0" }],
      }),
      webhooks: evaluateWebhookDeliveryHealth({ deliveries: [], paymentEventsCount: 0 }),
      integrations: evaluateIntegrationHealth([]),
      failedJobs: { socialPostsFailed: 0, googlePostsFailed: 0, messagesFailed: 0 },
    });

    assert.ok(csv.includes("'=CMD|"));
  });
});
