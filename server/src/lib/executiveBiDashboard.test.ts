import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildExecutiveBiDashboard,
  formatExecutiveBiCsv,
  normalizeBiWindow,
} from "./executiveBiDashboard.js";

describe("executiveBiDashboard", () => {
  it("normalizes BI time windows to 7, 30, or 90 days", () => {
    assert.equal(normalizeBiWindow(7), 7);
    assert.equal(normalizeBiWindow("90"), 90);
    assert.equal(normalizeBiWindow(14), 30);
    assert.equal(normalizeBiWindow(undefined), 30);
  });

  it("computes high weighted Executive Health Score and positive deltas for a thriving workspace", () => {
    const report = buildExecutiveBiDashboard({
      businessName: "Royal Sweets",
      city: "Indore",
      windowDays: 30,
      revenueCurrentPaise: 450_000_00,
      revenuePreviousPaise: 300_000_00,
      paidInvoicesCount: 60,
      ordersCurrentCount: 90,
      ordersPreviousCount: 70,
      khataDuePaise: 15_000_00,
      customersTotal: 320,
      customersWithDueCount: 4,
      openLeadsCount: 18,
      hotLeadsCount: 6,
      weightedPipelinePaise: 120_000_00,
      wonLeadsCurrent: 12,
      wonLeadsPrevious: 8,
      lostLeadsCurrent: 4,
      totalReviews: 120,
      newReviewsCurrent: 14,
      avgRating: 4.8,
      repliedReviewsCount: 114,
      trackedKeywords: 10,
      top3Keywords: 7,
      latestGeoGridSolv: 76,
      gbpPostsCurrent: 4,
      activeWorkflowsCount: 3,
      workflowRunsCurrent: 40,
      workflowRunsCompleted: 38,
      messagesSentCurrent: 180,
      messagesFailedCurrent: 4,
      aiCreditsBalance: 85,
      aiCreditsBurnedCurrent: 15,
      pendingAgentApprovals: 1,
      executedAgentActions: 12,
      dailySeries: [
        { date: "2026-12-17", revenuePaise: 15_000_00, ordersCount: 5, leadsCount: 2 },
        { date: "2026-12-18", revenuePaise: 22_000_00, ordersCount: 7, leadsCount: 3 },
      ],
    });

    assert.equal(report.kpis.revenueDeltaPct, 50);
    assert.equal(report.kpis.crmWinRatePct, 75);
    assert.equal(report.kpis.replyRatePct, 95);
    assert.equal(report.pillars.length, 6);
    assert.ok(report.overallScore >= 85);
    assert.ok(report.grade === "A+" || report.grade === "A");
    assert.ok(report.highlights.length >= 2);
  });

  it("flags critical Khata cashflow and low AI credit alerts when workspace is stressed", () => {
    const report = buildExecutiveBiDashboard({
      businessName: "Stress Test Traders",
      city: "Bhopal",
      windowDays: 30,
      revenueCurrentPaise: 50_000_00,
      revenuePreviousPaise: 90_000_00,
      paidInvoicesCount: 5,
      ordersCurrentCount: 5,
      ordersPreviousCount: 10,
      khataDuePaise: 80_000_00,
      customersTotal: 40,
      customersWithDueCount: 12,
      openLeadsCount: 0,
      hotLeadsCount: 0,
      weightedPipelinePaise: 0,
      wonLeadsCurrent: 0,
      wonLeadsPrevious: 2,
      lostLeadsCurrent: 3,
      totalReviews: 10,
      newReviewsCurrent: 0,
      avgRating: 3.4,
      repliedReviewsCount: 2,
      trackedKeywords: 6,
      top3Keywords: 0,
      latestGeoGridSolv: 15,
      gbpPostsCurrent: 0,
      activeWorkflowsCount: 0,
      workflowRunsCurrent: 0,
      workflowRunsCompleted: 0,
      messagesSentCurrent: 10,
      messagesFailedCurrent: 5,
      aiCreditsBalance: 3,
      aiCreditsBurnedCurrent: 47,
      pendingAgentApprovals: 6,
      executedAgentActions: 0,
      dailySeries: [],
    });

    assert.ok(report.overallScore < 50);
    assert.ok(report.alerts.some((a) => a.pillar === "REVENUE" && a.severity === "CRITICAL"));
    assert.ok(report.alerts.some((a) => a.pillar === "AI_AGENTS" && a.severity === "CRITICAL"));
    assert.ok(report.alerts.some((a) => a.pillar === "REPUTATION" && a.severity === "HIGH"));
  });

  it("neutralizes OWASP spreadsheet formulas in Executive BI CSV export", () => {
    const report = buildExecutiveBiDashboard({
      businessName: "=SUM(A1:A5) Store",
      city: "Indore",
      windowDays: 7,
      revenueCurrentPaise: 10000,
      revenuePreviousPaise: 10000,
      paidInvoicesCount: 1,
      ordersCurrentCount: 0,
      ordersPreviousCount: 0,
      khataDuePaise: 0,
      customersTotal: 1,
      customersWithDueCount: 0,
      openLeadsCount: 0,
      hotLeadsCount: 0,
      weightedPipelinePaise: 0,
      wonLeadsCurrent: 0,
      wonLeadsPrevious: 0,
      lostLeadsCurrent: 0,
      totalReviews: 0,
      newReviewsCurrent: 0,
      avgRating: 0,
      repliedReviewsCount: 0,
      trackedKeywords: 0,
      top3Keywords: 0,
      latestGeoGridSolv: null,
      gbpPostsCurrent: 0,
      activeWorkflowsCount: 0,
      workflowRunsCurrent: 0,
      workflowRunsCompleted: 0,
      messagesSentCurrent: 0,
      messagesFailedCurrent: 0,
      aiCreditsBalance: 50,
      aiCreditsBurnedCurrent: 0,
      pendingAgentApprovals: 0,
      executedAgentActions: 0,
      dailySeries: [],
    });

    const csv = formatExecutiveBiCsv(report);
    assert.ok(csv.includes(`"'=SUM(A1:A5) Store (7d Executive Health)"`));
  });
});
