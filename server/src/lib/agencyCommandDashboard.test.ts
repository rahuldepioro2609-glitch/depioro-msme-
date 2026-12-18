import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAgencyCommandDashboard,
  evaluateClientCommandRow,
  formatAgencyCommandCsv,
  normalizeAgencyDashboardWindow,
} from "./agencyCommandDashboard.js";

describe("Phase 142 — Agency Master Command Dashboard", () => {
  it("normalizes dashboard lookback windows cleanly", () => {
    assert.equal(normalizeAgencyDashboardWindow("7"), 7);
    assert.equal(normalizeAgencyDashboardWindow(90), 90);
    assert.equal(normalizeAgencyDashboardWindow("30"), 30);
    assert.equal(normalizeAgencyDashboardWindow("invalid"), 30);
  });

  it("scores healthy vs critical client workspaces with actionable alerts", () => {
    const healthy = evaluateClientCommandRow({
      businessId: "b1",
      name: "Apex Clinic",
      city: "Indore",
      clientCode: "CLI-APEX",
      groupName: "Healthcare",
      tier: "GROWTH",
      status: "ACTIVE",
      planCode: "PROFESSIONAL",
      aiCredits: 240,
      gbpConnected: true,
      monthlyRetainerPaise: 2500000,
      accountManagerName: "Riya",
      isActiveWorkspace: true,
      revenuePaise: 4500000,
      ordersCount: 18,
      openLeadsCount: 9,
      wonLeadsCount: 4,
      unrepliedReviewsCount: 0,
      avgRating: 4.8,
      reviewsCount: 42,
      activeWorkflowsCount: 3,
      messagesSentCount: 120,
    });
    assert.equal(healthy.healthScore, 100);
    assert.equal(healthy.grade, "A+");
    assert.equal(healthy.riskLevel, "HEALTHY");
    assert.equal(healthy.alerts.length, 0);

    const critical = evaluateClientCommandRow({
      businessId: "b2",
      name: "Slow Bakery",
      city: "Bhopal",
      clientCode: "CLI-SLOW",
      groupName: "Food",
      tier: "STANDARD",
      status: "AT_RISK",
      planCode: "FREE",
      aiCredits: 8,
      gbpConnected: false,
      monthlyRetainerPaise: 500000,
      accountManagerName: "Aman",
      isActiveWorkspace: false,
      revenuePaise: 0,
      ordersCount: 0,
      openLeadsCount: 2,
      wonLeadsCount: 0,
      unrepliedReviewsCount: 6,
      avgRating: 3.4,
      reviewsCount: 10,
      activeWorkflowsCount: 0,
      messagesSentCount: 0,
    });
    assert.equal(critical.riskLevel, "CRITICAL");
    assert.ok(critical.healthScore < 30);
    assert.ok(critical.alerts.some((a) => a.includes("GBP disconnected")));
    assert.ok(critical.alerts.some((a) => a.includes("Low AI credits")));
    assert.ok(critical.alerts.some((a) => a.includes("unreplied reviews")));
  });

  it("aggregates portfolio KPIs, weighted rating, group scorecards, and attention queue", () => {
    const report = buildAgencyCommandDashboard({
      agencyName: "Depioro Growth Partners",
      mode: "AGENCY",
      windowDays: 30,
      workspaces: [
        {
          businessId: "b1",
          name: "Alpha Store",
          city: "Indore",
          clientCode: "CLI-1",
          groupName: "Retail",
          tier: "GROWTH",
          status: "ACTIVE",
          planCode: "PROFESSIONAL",
          aiCredits: 200,
          gbpConnected: true,
          monthlyRetainerPaise: 1500000,
          accountManagerName: "Neha",
          isActiveWorkspace: true,
          revenuePaise: 8000000,
          ordersCount: 40,
          openLeadsCount: 12,
          wonLeadsCount: 5,
          unrepliedReviewsCount: 0,
          avgRating: 4.5,
          reviewsCount: 20,
          activeWorkflowsCount: 2,
          messagesSentCount: 90,
        },
        {
          businessId: "b2",
          name: "Beta Cafe",
          city: "Pune",
          clientCode: "CLI-2",
          groupName: "Food",
          tier: "STANDARD",
          status: "ACTIVE",
          planCode: "STARTER",
          aiCredits: 10,
          gbpConnected: false,
          monthlyRetainerPaise: 1000000,
          accountManagerName: "Neha",
          isActiveWorkspace: false,
          revenuePaise: 1000000,
          ordersCount: 5,
          openLeadsCount: 4,
          wonLeadsCount: 1,
          unrepliedReviewsCount: 5,
          avgRating: 3.5,
          reviewsCount: 20,
          activeWorkflowsCount: 0,
          messagesSentCount: 10,
        },
      ],
    });

    assert.equal(report.kpis.totalClients, 2);
    assert.equal(report.kpis.healthyCount, 1);
    assert.equal(report.kpis.criticalCount, 1);
    assert.equal(report.kpis.totalRevenuePaise, 9000000);
    assert.equal(report.kpis.totalRetainerPaise, 2500000);
    assert.equal(report.kpis.portfolioAvgRating, 4.0);
    assert.equal(report.attentionQueue.length, 1);
    assert.equal(report.attentionQueue[0].businessId, "b2");
    assert.equal(report.topPerformers[0].businessId, "b1");
    assert.equal(report.groupScorecards.length, 2);
  });

  it("neutralizes OWASP CSV formula injection in command dashboard export", () => {
    const row = evaluateClientCommandRow({
      businessId: "b1",
      name: "=HYPERLINK(\"http://evil\",\"Click\")",
      city: "Indore",
      clientCode: "+CODE",
      groupName: "@Group",
      tier: "STANDARD",
      status: "ACTIVE",
      planCode: "FREE",
      aiCredits: 50,
      gbpConnected: true,
      monthlyRetainerPaise: 0,
      accountManagerName: "",
      isActiveWorkspace: true,
      revenuePaise: 100000,
      ordersCount: 1,
      openLeadsCount: 0,
      wonLeadsCount: 0,
      unrepliedReviewsCount: 0,
      avgRating: 4.5,
      reviewsCount: 5,
      activeWorkflowsCount: 1,
      messagesSentCount: 5,
    });
    const csv = formatAgencyCommandCsv([row]);
    assert.ok(csv.includes("'+CODE"));
    assert.ok(csv.includes("'@Group"));
    assert.ok(csv.includes("'=HYPERLINK"));
  });
});
