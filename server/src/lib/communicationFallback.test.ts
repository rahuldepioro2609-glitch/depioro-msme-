import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  executeMultiChannelDispatch,
  formatFallbackLogsCsv,
  normalizeFallbackPolicy,
  resolveChannelExecutionPlan,
  summarizeChannelHealth,
} from "./communicationFallback.js";

describe("Phase 96 — Multi-Channel Communication Fallback & Cost Routing", () => {
  it("normalizes policy, deduplicates channel order, and clamps retry/cost bounds", () => {
    const policy = normalizeFallbackPolicy({
      mode: "COST_OPTIMIZED",
      channelOrder: ["SMS", "SMS", "WHATSAPP"],
      maxRetriesPerChannel: 9,
      retryBackoffSeconds: 5,
      maxCostPerMessagePaise: -20,
      costPaise: { WHATSAPP: 50, SMS: 20, CALL: 150 },
    });

    assert.equal(policy.mode, "COST_OPTIMIZED");
    assert.deepEqual(policy.channelOrder, ["SMS", "WHATSAPP", "CALL"]);
    assert.equal(policy.maxRetriesPerChannel, 3);
    assert.equal(policy.retryBackoffSeconds, 15);
    assert.equal(policy.maxCostPerMessagePaise, 0);
    assert.equal(policy.costPaise.SMS, 20);
  });

  it("orders channels by cost in COST_OPTIMIZED mode and pauses voice calls during IST quiet hours", () => {
    const policy = normalizeFallbackPolicy({
      mode: "COST_OPTIMIZED",
      channelOrder: ["WHATSAPP", "CALL", "SMS"],
      costPaise: { WHATSAPP: 45, SMS: 25, CALL: 120 },
      respectQuietHoursForVoice: true,
    });

    const plan = resolveChannelExecutionPlan({
      policy,
      isUrgent: false,
      inQuietHours: true,
    });

    assert.deepEqual(
      plan.steps.map((s) => s.channel),
      ["SMS", "WHATSAPP"],
    );
    assert.equal(plan.skipped.length, 1);
    assert.equal(plan.skipped[0].channel, "CALL");
    assert.equal(plan.skipped[0].reason, "QUIET_HOURS_VOICE");
    assert.equal(plan.estimatedMinCostPaise, 25);
  });

  it("cascades WhatsApp -> SMS -> Voice Call on failure with per-channel retries and tracks fallback", async () => {
    const policy = normalizeFallbackPolicy({
      enabled: true,
      mode: "RELIABILITY_FIRST",
      channelOrder: ["WHATSAPP", "SMS", "CALL"],
      maxRetriesPerChannel: 1,
      costPaise: { WHATSAPP: 45, SMS: 25, CALL: 120 },
      maxCostPerMessagePaise: 300,
    });

    const result = await executeMultiChannelDispatch({
      toE164: "+919876543210",
      body: "Order #ORD-501 confirmed!",
      policy,
      inQuietHours: false,
      senders: {
        WHATSAPP: async () => ({ ok: false, provider: "meta", error: "Rate limited" }),
        SMS: async () => ({ ok: true, provider: "twilio", ref: "SM123" }),
        CALL: async () => ({ ok: true, provider: "twilio", ref: "CA999" }),
      },
    });

    assert.equal(result.delivered, true);
    assert.equal(result.finalChannel, "SMS");
    assert.equal(result.finalProvider, "twilio");
    assert.equal(result.fallbackTriggered, true);
    assert.equal(result.totalCostPaise, 25);
    assert.equal(result.attempts.length, 3);
    assert.equal(result.attempts[0].channel, "WHATSAPP");
    assert.equal(result.attempts[1].channel, "WHATSAPP");
    assert.equal(result.attempts[2].channel, "SMS");
  });

  it("summarizes 30-day multi-channel delivery rates/spend and neutralizes CSV formula injection", () => {
    const policy = normalizeFallbackPolicy({
      costPaise: { WHATSAPP: 45, SMS: 25, CALL: 120 },
    });

    const summary = summarizeChannelHealth(
      [
        { channel: "WHATSAPP", status: "SENT", count: 90 },
        { channel: "WHATSAPP", status: "FAILED", count: 10 },
        { channel: "SMS", status: "SENT", count: 10 },
        { channel: "CALL", status: "SENT", count: 2 },
      ],
      policy,
    );

    assert.equal(summary.totalSent, 102);
    assert.equal(summary.totalFailed, 10);
    assert.equal(summary.overallDeliveryRatePct, 91);
    assert.equal(summary.totalSpendPaise, 90 * 45 + 10 * 25 + 2 * 120);

    const csv = formatFallbackLogsCsv([
      {
        createdAt: "2026-06-01T10:00:00.000Z",
        channel: "SMS",
        kind: "FALLBACK_TEST",
        to: "+919876543210",
        status: "FAILED",
        provider: "twilio",
        error: "=SUM(A1:A5) provider error",
      },
    ]);
    assert.ok(csv.includes("\"'=SUM(A1:A5) provider error\""));
  });
});
