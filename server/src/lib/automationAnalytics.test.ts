import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAutomationAnalyticsReport,
  formatAutomationAnalyticsCsv,
  normalizeAnalyticsWindow,
} from "./automationAnalytics.js";

describe("Phase 119 — Automation Analytics & Conversion Funnel", () => {
  it("normalizes analytics windows strictly to 7, 30, or 90 days", () => {
    assert.equal(normalizeAnalyticsWindow(7), 7);
    assert.equal(normalizeAnalyticsWindow("90"), 90);
    assert.equal(normalizeAnalyticsWindow(45), 30);
    assert.equal(normalizeAnalyticsWindow(undefined), 30);
  });

  it("computes funnel stages, KPIs, and attributed revenue by normalized Indian phone", () => {
    const now = new Date("2026-12-18T08:00:00.000Z");
    const report = buildAutomationAnalyticsReport({
      windowDays: 30,
      workflows: [
        { id: "wf1", name: "Welcome Flow", triggerType: "LEAD_CREATED", status: "ACTIVE" },
      ],
      runs: [
        { id: "r1", workflowId: "wf1", status: "COMPLETED", contactPhone: "+91 9876543210", createdAt: now },
        { id: "r2", workflowId: "wf1", status: "FAILED", contactPhone: "9000011111", createdAt: now },
      ],
      messages: [
        { id: "m1", channel: "WHATSAPP", kind: "DRIP_SEQUENCE_STEP", to: "9876543210", status: "READ", createdAt: now },
        { id: "m2", channel: "WHATSAPP", kind: "OCCASION_OFFER", to: "9000011111", status: "FAILED", createdAt: now },
      ],
      leads: [
        { id: "l1", phone: "+91-98765-43210", status: "WON", lastContactedAt: now, updatedAt: now },
      ],
      revenueEvents: [
        { phone: "9876543210", amountPaise: 250000, paidAt: now },
        { phone: "9999988888", amountPaise: 999900, paidAt: now }, // unreached — ignored
      ],
      now,
    });

    assert.equal(report.kpis.totalRuns, 2);
    assert.equal(report.kpis.runSuccessRatePct, 50);
    assert.equal(report.kpis.deliveryRatePct, 50);
    assert.equal(report.kpis.uniqueContactsReached, 2);
    assert.equal(report.kpis.convertedContacts, 1);
    assert.equal(report.kpis.attributedRevenuePaise, 250000);
    assert.equal(report.funnel.length, 5);
    assert.equal(report.funnel[3].count, 1); // Goal won
    assert.equal(report.funnel[4].count, 1); // Paid customer
  });

  it("aggregates workflow leaderboard, journey breakdown, and daily IST trend buckets", () => {
    const now = new Date("2026-12-18T08:00:00.000Z");
    const report = buildAutomationAnalyticsReport({
      windowDays: 7,
      workflows: [
        { id: "wf_low", name: "Low Volume", triggerType: "ORDER_CREATED", status: "ACTIVE" },
        { id: "wf_high", name: "High Volume", triggerType: "LEAD_CREATED", status: "ACTIVE" },
      ],
      runs: [
        { id: "r1", workflowId: "wf_high", status: "COMPLETED", contactPhone: "9876543210", createdAt: now },
        { id: "r2", workflowId: "wf_high", status: "COMPLETED", contactPhone: "9876543211", createdAt: now },
        { id: "r3", workflowId: "wf_low", status: "SKIPPED", contactPhone: "9876543212", createdAt: now },
      ],
      messages: [
        { id: "m1", channel: "WHATSAPP", kind: "LOW_RATING_RECOVERY", to: "9876543210", status: "SENT", createdAt: now },
      ],
      leads: [],
      revenueEvents: [],
      now,
    });

    assert.equal(report.workflows[0].workflowId, "wf_high");
    assert.equal(report.workflows[0].successRatePct, 100);
    assert.equal(report.journeys[0].kind, "LOW_RATING_RECOVERY");
    assert.equal(report.dailyTrend.length, 7);
    assert.equal(report.dailyTrend[6].runs, 3);
    assert.equal(report.dailyTrend[6].messagesSent, 1);
  });

  it("neutralizes OWASP CSV formula injection on workflow names", () => {
    const now = new Date("2026-12-18T08:00:00.000Z");
    const report = buildAutomationAnalyticsReport({
      windowDays: 7,
      workflows: [
        { id: "wf1", name: "=SUM(A1:A2)", triggerType: "LEAD_CREATED", status: "ACTIVE" },
      ],
      runs: [],
      messages: [],
      leads: [],
      revenueEvents: [],
      now,
    });
    const csv = formatAutomationAnalyticsCsv(report);
    assert.ok(csv.includes(`"'=SUM(A1:A2)"`));
  });
});
