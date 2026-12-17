import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildEventIdempotencyKey,
  computeWorkflowSummary,
  evaluateConditionStep,
  evaluateIstQuietHours,
  formatWorkflowRunsCsv,
  interpolateWorkflowTemplate,
  matchesTriggerConfig,
  normalizeTriggerConfig,
  normalizeWorkflowSteps,
} from "./workflowEngine.js";

describe("Phase 111 — Event-Driven Marketing Automation Engine", () => {
  it("validates and normalizes workflow steps and rejects invalid webhooks or empty messages", () => {
    const valid = normalizeWorkflowSteps([
      {
        type: "CONDITION",
        name: "High Value Check",
        config: { field: "amountInr", operator: "gte", value: 2500 },
      },
      {
        type: "SEND_WHATSAPP",
        name: "Thank You WA",
        config: { message: "Namaste {{contactName}}, thanks for your ₹{{amountInr}} order!" },
      },
      {
        type: "ADD_CRM_TAG",
        config: { tag: "VIP-Buyer!" },
      },
      {
        type: "DELAY",
        config: { delayMinutes: 120 },
      },
    ]);
    assert.equal(valid.errors.length, 0);
    assert.equal(valid.steps.length, 4);
    assert.equal(valid.steps[2].config.tag, "vip-buyer");

    const invalid = normalizeWorkflowSteps([
      { type: "SEND_WHATSAPP", config: { message: "" } },
      { type: "WEBHOOK", config: { webhookUrl: "http://insecure.local/hook" } },
    ]);
    assert.equal(invalid.errors.length, 2);
  });

  it("matches trigger configs, evaluates condition branches, and interpolates templates safely", () => {
    const triggerCfg = normalizeTriggerConfig({
      source: "WHATSAPP",
      minAmountPaise: 100_000,
      maxRating: 3,
    });
    assert.equal(
      matchesTriggerConfig(triggerCfg, { source: "whatsapp", amountPaise: 150_000, rating: 2 }),
      true,
    );
    assert.equal(
      matchesTriggerConfig(triggerCfg, { source: "GBP", amountPaise: 150_000, rating: 2 }),
      false,
    );
    assert.equal(
      matchesTriggerConfig(triggerCfg, { source: "WHATSAPP", amountPaise: 150_000, rating: 5 }),
      false,
    );

    assert.equal(
      evaluateConditionStep({ field: "amountInr", operator: "gte", value: 1000 }, { amountInr: 2500 }),
      true,
    );
    assert.equal(
      evaluateConditionStep({ field: "tag", operator: "contains", value: "vip" }, { tag: "vip-gold" }),
      true,
    );

    const rendered = interpolateWorkflowTemplate(
      "Hi {{contactName}} from {{businessName}} — Order #{{orderNumber}} confirmed!",
      { contactName: "Priya", businessName: "Shree Mart", orderNumber: 1042 },
    );
    assert.equal(rendered, "Hi Priya from Shree Mart — Order #1042 confirmed!");
  });

  it("computes deterministic idempotency keys and enforces IST quiet hours (21:00–09:00 IST)", () => {
    const keyA = buildEventIdempotencyKey({
      workflowId: "wf_1",
      triggerEvent: "ORDER_PLACED",
      contactKey: "+919876543210",
      eventId: "ord_99",
    });
    const keyB = buildEventIdempotencyKey({
      workflowId: "wf_1",
      triggerEvent: "ORDER_PLACED",
      contactKey: "+919876543210",
      eventId: "ord_99",
    });
    const keyC = buildEventIdempotencyKey({
      workflowId: "wf_1",
      triggerEvent: "ORDER_PLACED",
      contactKey: "+919876543210",
      eventId: "ord_100",
    });
    assert.equal(keyA, keyB);
    assert.notEqual(keyA, keyC);

    // 17:00 UTC = 22:30 IST (quiet hours -> next allowed at 09:00 IST next day = 03:30 UTC)
    const lateNight = new Date("2026-12-17T17:00:00.000Z");
    const q1 = evaluateIstQuietHours(lateNight);
    assert.equal(q1.isQuiet, true);
    assert.equal(q1.nextAllowedAt.toISOString(), "2026-12-18T03:30:00.000Z");

    // 06:00 UTC = 11:30 IST (daytime -> allowed immediately)
    const daytime = new Date("2026-12-17T06:00:00.000Z");
    const q2 = evaluateIstQuietHours(daytime);
    assert.equal(q2.isQuiet, false);
  });

  it("computes portfolio KPI summary and neutralizes OWASP CSV formula injection", () => {
    const summary = computeWorkflowSummary(
      [
        { status: "ACTIVE", totalRuns: 20, completedRuns: 18, failedRuns: 1 },
        { status: "PAUSED", totalRuns: 5, completedRuns: 4, failedRuns: 1 },
        { status: "DRAFT", totalRuns: 0, completedRuns: 0, failedRuns: 0 },
      ],
      1,
    );
    assert.equal(summary.totalWorkflows, 3);
    assert.equal(summary.activeWorkflows, 1);
    assert.equal(summary.totalRuns, 25);
    assert.equal(summary.completionRatePct, 88);
    assert.equal(summary.waitingRuns, 1);

    const csv = formatWorkflowRunsCsv([
      {
        id: "run_1",
        workflowName: "=HYPERLINK(\"http://evil\")",
        triggerEvent: "LEAD_CREATED",
        contactName: "+CMD()",
        contactPhone: "+919876543210",
        status: "COMPLETED",
        stepsExecuted: 3,
        error: null,
        startedAt: "2026-12-17T10:00:00.000Z",
        completedAt: "2026-12-17T10:00:01.000Z",
      },
    ]);
    assert.ok(csv.includes("'=HYPERLINK"));
    assert.ok(csv.includes("'+CMD()"));
  });
});
