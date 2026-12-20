import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeSaasRevenueMetrics,
  formatRevenueMetricsCsv,
  normalizeMrrPaise,
  normalizeRevenueUnitEconomics,
} from "./adminRevenueMetrics.js";

const NOW = new Date("2026-12-20T08:00:00.000Z");

describe("adminRevenueMetrics", () => {
  it("normalizes MRR for monthly, annual, and free plans and computes churn/ARPU/LTV", () => {
    assert.equal(
      normalizeMrrPaise({ planCode: "FREE", billingCycle: "MONTHLY", monthlyPricePaise: 99900, annualPricePaise: 999000 }),
      0,
    );
    assert.equal(
      normalizeMrrPaise({ planCode: "STARTER", billingCycle: "ANNUAL", monthlyPricePaise: 99900, annualPricePaise: 960000 }),
      80000,
    );

    const snapshot = computeSaasRevenueMetrics({
      now: NOW,
      windowDays: 30,
      totalBusinesses: 10,
      subscriptions: [
        {
          id: "s1",
          businessId: "b1",
          status: "ACTIVE",
          billingCycle: "MONTHLY",
          planCode: "STARTER",
          planName: "Starter",
          monthlyPricePaise: 100000,
          annualPricePaise: 1000000,
          createdAt: new Date("2026-10-01T00:00:00Z"),
          updatedAt: new Date("2026-11-01T00:00:00Z"),
        },
        {
          id: "s2",
          businessId: "b2",
          status: "ACTIVE",
          billingCycle: "ANNUAL",
          planCode: "PROFESSIONAL",
          planName: "Professional",
          monthlyPricePaise: 250000,
          annualPricePaise: 2400000,
          createdAt: new Date("2026-09-01T00:00:00Z"),
          updatedAt: new Date("2026-11-10T00:00:00Z"),
        },
        {
          id: "s3",
          businessId: "b3",
          status: "PAST_DUE",
          billingCycle: "MONTHLY",
          planCode: "STARTER",
          planName: "Starter",
          monthlyPricePaise: 100000,
          annualPricePaise: 1000000,
          createdAt: new Date("2026-10-01T00:00:00Z"),
          updatedAt: new Date("2026-12-15T00:00:00Z"),
        },
        {
          id: "s4",
          businessId: "b4",
          status: "CANCELLED",
          billingCycle: "MONTHLY",
          planCode: "STARTER",
          planName: "Starter",
          monthlyPricePaise: 100000,
          annualPricePaise: 1000000,
          createdAt: new Date("2026-08-01T00:00:00Z"),
          updatedAt: new Date("2026-12-10T00:00:00Z"),
        },
      ],
      payments: [],
      creditLedger: [],
    });

    assert.equal(snapshot.kpis.mrrPaise, 300000);
    assert.equal(snapshot.kpis.arrPaise, 3600000);
    assert.equal(snapshot.kpis.atRiskMrrPaise, 100000);
    assert.equal(snapshot.kpis.arpuPaise, 150000);
    assert.equal(snapshot.kpis.cancelledInWindow, 1);
    assert.equal(snapshot.kpis.churnRatePct, 33.3);
    assert.ok(snapshot.kpis.estimatedLtvPaise > 0);
  });

  it("computes revenue growth, billing cycle split, and plan share percentages", () => {
    const snapshot = computeSaasRevenueMetrics({
      now: NOW,
      windowDays: 30,
      totalBusinesses: 4,
      subscriptions: [
        {
          id: "s1",
          businessId: "b1",
          status: "ACTIVE",
          billingCycle: "MONTHLY",
          planCode: "STARTER",
          planName: "Starter",
          monthlyPricePaise: 100000,
          annualPricePaise: 1200000,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: "s2",
          businessId: "b2",
          status: "ACTIVE",
          billingCycle: "ANNUAL",
          planCode: "BUSINESS",
          planName: "Business",
          monthlyPricePaise: 400000,
          annualPricePaise: 3600000,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      payments: [
        { id: "p1", amountPaise: 150000, currency: "INR", status: "PAID", paidAt: new Date("2026-12-10T00:00:00Z"), createdAt: new Date("2026-12-10T00:00:00Z") },
        { id: "p2", amountPaise: 100000, currency: "INR", status: "PAID", paidAt: new Date("2026-11-05T00:00:00Z"), createdAt: new Date("2026-11-05T00:00:00Z") },
        { id: "p3", amountPaise: 25000, currency: "INR", status: "FAILED", paidAt: null, createdAt: new Date("2026-12-12T00:00:00Z") },
      ],
      creditLedger: [],
    });

    assert.equal(snapshot.kpis.collectedInWindowPaise, 150000);
    assert.equal(snapshot.kpis.collectedPrevWindowPaise, 100000);
    assert.equal(snapshot.kpis.revenueGrowthPct, 50);
    assert.equal(snapshot.kpis.failedPaymentCount, 1);
    assert.equal(snapshot.kpis.failedPaymentAmountPaise, 25000);
    assert.equal(snapshot.billingCycleBreakdown[0].sharePct, 25);
    assert.equal(snapshot.billingCycleBreakdown[1].sharePct, 75);
    assert.equal(snapshot.planBreakdown.length, 2);
  });

  it("calculates AI margin, gateway fees, infra overhead, and clamps unit economics", () => {
    const econ = normalizeRevenueUnitEconomics({
      aiCostPerCreditPaise: 999999,
      paymentGatewayFeeBps: -10,
      monthlyInfraOverheadPaise: 50000,
    });
    assert.equal(econ.aiCostPerCreditPaise, 10000);
    assert.equal(econ.paymentGatewayFeeBps, 0);
    assert.equal(econ.monthlyInfraOverheadPaise, 50000);

    const snapshot = computeSaasRevenueMetrics({
      now: NOW,
      windowDays: 30,
      totalBusinesses: 2,
      unitEconomics: {
        aiCostPerCreditPaise: 100,
        paymentGatewayFeeBps: 200,
        monthlyInfraOverheadPaise: 10000,
      },
      subscriptions: [],
      payments: [
        { id: "p1", amountPaise: 200000, currency: "INR", status: "PAID", paidAt: new Date("2026-12-12T00:00:00Z"), createdAt: new Date("2026-12-12T00:00:00Z") },
        { id: "p2", amountPaise: 20000, currency: "INR", status: "REFUNDED", paidAt: new Date("2026-12-14T00:00:00Z"), createdAt: new Date("2026-12-14T00:00:00Z") },
      ],
      creditLedger: [
        { delta: -120, reason: "AI_POST", createdAt: new Date("2026-12-11T00:00:00Z") },
        { delta: -30, reason: "AI_CHAT", createdAt: new Date("2026-12-12T00:00:00Z") },
        { delta: 20, reason: "AI_REFUND", createdAt: new Date("2026-12-13T00:00:00Z") },
      ],
    });

    assert.equal(snapshot.kpis.netRevenuePaise, 180000);
    assert.equal(snapshot.aiMargin.creditsConsumed, 150);
    assert.equal(snapshot.aiMargin.creditsRefunded, 20);
    assert.equal(snapshot.aiMargin.aiCostPaise, 13000);
    assert.equal(snapshot.aiMargin.gatewayFeesPaise, 4000);
    assert.equal(snapshot.aiMargin.infraOverheadPaise, 10000);
    assert.equal(snapshot.aiMargin.grossProfitPaise, 153000);
    assert.equal(snapshot.aiMargin.grossMarginPct, 85);
    assert.equal(snapshot.aiMargin.modules[0].reason, "AI_POST");
  });

  it("neutralizes OWASP CSV formula injection in exported revenue metrics", () => {
    const snapshot = computeSaasRevenueMetrics({
      now: NOW,
      windowDays: 30,
      totalBusinesses: 1,
      subscriptions: [],
      payments: [],
      creditLedger: [{ delta: -5, reason: "=SUM(1,1)", createdAt: new Date("2026-12-10T00:00:00Z") }],
    });

    const csv = formatRevenueMetricsCsv(snapshot);
    assert.ok(csv.includes("'=SUM(1,1)"));
    assert.equal(snapshot.monthlyTrend.length, 6);
  });
});
