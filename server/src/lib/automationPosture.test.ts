import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAutomationAnalyticsReport,
  formatAutomationAnalyticsCsv,
} from "./automationAnalytics.js";
import {
  checkContactEligibility,
  formatGuardrailsCsv,
  normalizeGuardrailsConfig,
} from "./automationGuardrails.js";
import { detectWorkflowCycleRisk, getAutomationPosture } from "./automationPosture.js";
import { formatDripLogsCsv } from "./leadDripSequences.js";
import { formatRecoveryCsv } from "./lowRatingRecovery.js";
import {
  evaluateMissedCallEvent,
  formatResponderEventsCsv,
  normalizeResponderConfig,
} from "./missedCallResponder.js";
import {
  buildOccasionDispatchPlan,
  formatOccasionLogCsv,
  normalizeOccasionConfig,
} from "./occasionJourneys.js";
import { buildEventIdempotencyKey, formatWorkflowRunsCsv } from "./workflowEngine.js";

describe("Phase 120 — Stage 12 Marketing Automation Verification, Loop-Prevention & Posture Suite", () => {
  it("reports 100/100 automation posture across all 10 Stage 12 controls and accurate capabilities", () => {
    const posture = getAutomationPosture();
    assert.equal(posture.score, 100);
    assert.equal(posture.maxScore, 100);
    assert.equal(Object.values(posture.controls).every(Boolean), true);
    assert.equal(posture.summary.triggersCount, 8);
    assert.equal(posture.summary.stepsCount, 8);
    assert.equal(posture.summary.recipesCount, 8);
    assert.equal(posture.summary.festivalsCount, 12);
    assert.equal(posture.summary.goalExitsCount, 5);
    assert.equal(posture.summary.analyticsWindows, "7,30,90");
  });

  it("detects self-triggering tag/stage workflow loops and passes acyclic blueprints", () => {
    const tagLoop = detectWorkflowCycleRisk({
      triggerType: "TAG_ADDED",
      triggerConfig: { tag: "vip" },
      steps: [{ id: "s1", type: "ADD_TAG", config: { tag: "VIP" } }],
    });
    assert.equal(tagLoop.safe, false);
    assert.ok(tagLoop.risks[0].includes("Self-triggering tag loop"));

    const stageLoop = detectWorkflowCycleRisk({
      triggerType: "LEAD_STAGE_CHANGED",
      triggerConfig: { stageSlug: "proposal" },
      steps: [{ id: "s1", type: "UPDATE_LEAD_STAGE", config: { stageSlug: "proposal" } }],
    });
    assert.equal(stageLoop.safe, false);
    assert.ok(stageLoop.risks[0].includes("Self-triggering stage loop"));

    const clean = detectWorkflowCycleRisk({
      triggerType: "LEAD_CREATED",
      triggerConfig: {},
      steps: [
        { id: "s1", type: "SEND_WHATSAPP", config: { message: "Welcome!" } },
        { id: "s2", type: "ADD_TAG", config: { tag: "welcomed" } },
      ],
    });
    assert.equal(clean.safe, true);
    assert.equal(clean.risks.length, 0);
  });

  it("enforces deterministic SHA-256 event idempotency, cooldowns, yearly dedupe, and frequency caps", () => {
    const keyA = buildEventIdempotencyKey({
      workflowId: "wf_1",
      triggerEvent: "LEAD_CREATED",
      eventId: "evt_123",
      contactKey: "+919876543210",
    });
    const keyB = buildEventIdempotencyKey({
      workflowId: "wf_1",
      triggerEvent: "LEAD_CREATED",
      eventId: "evt_123",
      contactKey: "+919876543210",
    });
    const keyC = buildEventIdempotencyKey({
      workflowId: "wf_1",
      triggerEvent: "LEAD_CREATED",
      eventId: "evt_124",
      contactKey: "+919876543210",
    });
    assert.equal(keyA, keyB);
    assert.notEqual(keyA, keyC);

    // Missed-call cooldown prevents duplicate auto-textback inside cooldown window
    const now = new Date("2026-12-18T06:30:00.000Z"); // 12:00 IST
    const responderCfg = normalizeResponderConfig({
      missedCall: { enabled: true, cooldownMinutes: 60 },
      recentEvents: [
        {
          id: "mc_prev",
          kind: "MISSED_CALL",
          contactName: "Aarav",
          contactPhone: "9876543210",
          leadId: null,
          status: "SENT",
          message: "Previous textback",
          createdAt: new Date(now.getTime() - 10 * 60_000).toISOString(),
        },
      ],
    });
    const missedEval = evaluateMissedCallEvent({
      config: responderCfg,
      businessName: "Depioro Store",
      callerPhone: "+91 9876543210",
      now,
    });
    assert.equal(missedEval.shouldRespond, false);
    assert.equal(missedEval.status, "SUPPRESSED_COOLDOWN");

    // Occasion yearly deduplication skips already-sent keys
    const occCfg = normalizeOccasionConfig({
      customerDates: [{ customerId: "c1", birthday: "12-18", anniversary: null }],
      sentKeys: ["BIRTHDAY:c1:2026"],
    });
    const occPlan = buildOccasionDispatchPlan({
      config: occCfg,
      businessName: "Depioro Store",
      customers: [{ id: "c1", name: "Priya", phone: "9876543210" }],
      now,
    });
    assert.equal(occPlan.planned.length, 0);
    assert.equal(occPlan.skippedAlreadySent, 1);

    // Guardrails block contact when daily cap or goal exit is hit
    const guardCfg = normalizeGuardrailsConfig({
      maxMessagesPerDay: 1,
      enabledGoalExits: ["LEAD_WON"],
    });
    const capRes = checkContactEligibility({
      config: guardCfg,
      phone: "9876543210",
      recentSentTimestamps: [new Date(now.getTime() - 3_600_000)],
      now,
    });
    assert.equal(capRes.allowed, false);
    assert.equal(capRes.status, "BLOCKED_DAILY_CAP");
  });

  it("neutralizes OWASP CSV formula injection across all Stage 12 automation exporters", () => {
    const evil = "=CMD|' /C calc'!A0";
    const nowIso = "2026-12-18T06:30:00.000Z";

    assert.ok(
      formatWorkflowRunsCsv([
        {
          id: "r1",
          workflowName: evil,
          triggerEvent: "LEAD_CREATED",
          contactName: "+HYPERLINK()",
          contactPhone: "9876543210",
          status: "COMPLETED",
          stepsExecuted: 1,
          error: null,
          startedAt: new Date(nowIso),
          completedAt: new Date(nowIso),
        },
      ]).includes("'=CMD"),
    );

    assert.ok(
      formatOccasionLogCsv([
        {
          id: "o1",
          occasionKey: "k1",
          type: "BIRTHDAY",
          occasionName: "Birthday",
          customerId: "c1",
          customerName: evil,
          phone: "9876543210",
          couponCode: "BDAY-123",
          message: "Hi",
          status: "SENT",
          sentAt: nowIso,
        },
      ]).includes("'=CMD"),
    );

    assert.ok(
      formatResponderEventsCsv([
        {
          id: "m1",
          kind: "MISSED_CALL",
          contactName: evil,
          contactPhone: "9876543210",
          leadId: null,
          status: "SENT",
          message: "Hi",
          createdAt: nowIso,
        },
      ]).includes("'=CMD"),
    );

    assert.ok(
      formatDripLogsCsv([
        {
          id: "d1",
          sequenceId: "s1",
          sequenceName: evil,
          enrollmentId: "e1",
          leadId: "l1",
          contactName: "Aarav",
          contactPhone: "9876543210",
          stepOrder: 1,
          stepTitle: "Step 1",
          channel: "WHATSAPP",
          message: "Hi",
          status: "SENT",
          sentAt: nowIso,
        },
      ]).includes("'=CMD"),
    );

    assert.ok(
      formatRecoveryCsv([
        {
          id: "rec1",
          signalKey: "review:1",
          source: "GOOGLE_REVIEW",
          sourceId: "1",
          customerName: evil,
          customerPhone: null,
          rating: 1,
          feedbackText: "Bad",
          couponCode: "SORRY-12345",
          messageSent: null,
          status: "OPEN",
          slaBreached: true,
          createdAt: nowIso,
          resolvedAt: null,
        },
      ]).includes("'=CMD"),
    );

    assert.ok(
      formatGuardrailsCsv([
        {
          id: "g1",
          phone: "9876543210",
          contactName: evil,
          channel: "WHATSAPP",
          status: "ALLOWED",
          reason: "OK",
          sentLast24h: 0,
          sentLast7d: 0,
          goalEvent: null,
          checkedAt: nowIso,
        },
      ]).includes("'=CMD"),
    );

    const report = buildAutomationAnalyticsReport({
      windowDays: 7,
      workflows: [{ id: "w1", name: evil, triggerType: "LEAD_CREATED", status: "ACTIVE" }],
      runs: [],
      messages: [],
      leads: [],
      revenueEvents: [],
    });
    assert.ok(formatAutomationAnalyticsCsv(report).includes("'=CMD"));
  });
});
