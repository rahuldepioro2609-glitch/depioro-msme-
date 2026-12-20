import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeAiProviderUsageReport,
  formatAiMonitorCsv,
  normalizeAiProviderBudget,
} from "./adminAiMonitor.js";

const NOW = new Date("2026-12-20T08:00:00.000Z");

describe("adminAiMonitor", () => {
  it("prefers explicit meta token telemetry and falls back to profile estimates", () => {
    const report = computeAiProviderUsageReport({
      now: NOW,
      windowDays: 30,
      activeProvider: "gemini",
      activeModel: "gemini-2.0-flash",
      ledgerRows: [
        {
          businessId: "b1",
          businessName: "Shop One",
          delta: -2,
          reason: "AI_POST",
          meta: { provider: "claude", inputTokens: 1000, outputTokens: 500 },
          createdAt: new Date("2026-12-19T10:00:00Z"),
        },
        {
          businessId: "b2",
          businessName: "Shop Two",
          delta: -1,
          reason: "AI_REPLY",
          meta: null,
          createdAt: new Date("2026-12-19T11:00:00Z"),
        },
      ],
    });

    assert.equal(report.kpis.totalCalls, 2);
    assert.equal(report.kpis.totalCredits, 3);
    assert.equal(report.kpis.hasEstimatedTelemetry, true);
    assert.equal(report.byProvider.length, 2);
    assert.equal(report.byProvider[0].provider, "claude");
    assert.equal(report.byProvider[0].totalTokens, 1500);
    assert.ok(report.byProvider[0].estimatedCostPaise > report.byProvider[1].estimatedCostPaise);
  });

  it("computes refund error rate, budget utilization, and alert status", () => {
    const report = computeAiProviderUsageReport({
      now: NOW,
      windowDays: 30,
      activeProvider: "gemini",
      activeModel: "gemini-2.0-flash",
      budget: { monthlyBudgetPaise: 20_000, alertThresholdPct: 80, usdToInr: 84 },
      ledgerRows: [
        {
          businessId: "b1",
          businessName: "Alpha",
          delta: -5,
          reason: "AI_IMAGE",
          meta: { provider: "gemini", costPaise: 18_000 },
          createdAt: new Date("2026-12-18T10:00:00Z"),
        },
        {
          businessId: "b1",
          businessName: "Alpha",
          delta: 5,
          reason: "AI_REFUND",
          meta: null,
          createdAt: new Date("2026-12-18T11:00:00Z"),
        },
      ],
    });

    assert.equal(report.kpis.refundedCalls, 1);
    assert.equal(report.kpis.errorRefundRatePct, 50);
    assert.equal(report.kpis.budgetUtilizationPct, 90);
    assert.equal(report.kpis.budgetStatus, "WARNING");
  });

  it("aggregates top tenants and daily trend buckets cleanly", () => {
    const report = computeAiProviderUsageReport({
      now: NOW,
      windowDays: 7,
      activeProvider: "gemini",
      activeModel: "gemini-2.0-flash",
      ledgerRows: [
        { businessId: "b1", businessName: "Small", delta: -1, reason: "AI_CHAT", meta: null, createdAt: new Date("2026-12-19T00:00:00Z") },
        { businessId: "b2", businessName: "Whale", delta: -10, reason: "AI_AUDIT", meta: null, createdAt: new Date("2026-12-19T02:00:00Z") },
        { businessId: "b2", businessName: "Whale", delta: -4, reason: "AI_POST", meta: null, createdAt: new Date("2026-12-20T01:00:00Z") },
      ],
    });

    assert.equal(report.topTenants[0].businessId, "b2");
    assert.equal(report.topTenants[0].credits, 14);
    assert.equal(report.dailyTrend.length, 7);
    assert.equal(report.byModule[0].reason, "AI_AUDIT");
  });

  it("clamps budget config and neutralizes OWASP CSV formula injection", () => {
    const budget = normalizeAiProviderBudget({ monthlyBudgetPaise: 1, alertThresholdPct: 200, usdToInr: 10 });
    assert.equal(budget.monthlyBudgetPaise, 10000);
    assert.equal(budget.alertThresholdPct, 100);
    assert.equal(budget.usdToInr, 50);

    const report = computeAiProviderUsageReport({
      now: NOW,
      windowDays: 30,
      activeProvider: "gemini",
      activeModel: "gemini-2.0-flash",
      ledgerRows: [
        { businessId: "b1", businessName: "=HYPERLINK(\"x\")", delta: -2, reason: "AI_POST", meta: null, createdAt: new Date("2026-12-19T00:00:00Z") },
      ],
    });
    const csv = formatAiMonitorCsv(report);
    assert.ok(csv.includes("'=HYPERLINK("));
  });
});
