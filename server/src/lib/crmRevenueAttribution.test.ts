import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildRevenueAttributionReport,
  formatRevenueAttributionCsv,
  normalizeChannelSpendConfig,
} from "./crmRevenueAttribution.js";

describe("Phase 109 — CRM Revenue Attribution & Channel ROI Engine", () => {
  const now = new Date("2026-12-17T10:00:00Z");

  const stages = [
    { id: "st1", name: "New Lead", color: "#6366F1", position: 1, isWon: false, isLost: false },
    { id: "st2", name: "Proposal", color: "#F59E0B", position: 2, isWon: false, isLost: false },
    { id: "st3", name: "Closed Won", color: "#10B981", position: 3, isWon: true, isLost: false },
    { id: "st4", name: "Closed Lost", color: "#EF4444", position: 4, isWon: false, isLost: true },
  ];

  it("attributes won deals and downstream customer invoices/orders by first-touch source", () => {
    const spendConfig = normalizeChannelSpendConfig({
      spendBySourcePaise: {
        WHATSAPP: 500_000, // ₹5,000
        GBP: 200_000, // ₹2,000
      },
      updatedAt: now.toISOString(),
    });

    const report = buildRevenueAttributionReport({
      window: "90",
      now,
      stages,
      spendConfig,
      leads: [
        {
          id: "l1",
          name: "Ramesh Traders",
          phone: "+919876543210",
          company: "Gupta Traders",
          customerId: "c1",
          source: "WHATSAPP",
          status: "WON",
          stageId: "st3",
          estimatedValuePaise: 2_500_000, // ₹25,000
          createdAt: "2026-12-01T10:00:00Z",
          wonAt: "2026-12-06T10:00:00Z", // 5 days cycle
          updatedAt: "2026-12-06T10:00:00Z",
        },
        {
          id: "l2",
          name: "Priya Cafe",
          phone: "+919822334455",
          company: "Sharma Cafe",
          customerId: null,
          source: "GBP",
          status: "WON",
          stageId: "st3",
          estimatedValuePaise: 1_500_000, // ₹15,000
          createdAt: "2026-12-10T10:00:00Z",
          wonAt: "2026-12-12T10:00:00Z", // 2 days cycle
          updatedAt: "2026-12-12T10:00:00Z",
        },
        {
          id: "l3",
          name: "Lost Deal",
          phone: "+919811122233",
          company: null,
          customerId: null,
          source: "WHATSAPP",
          status: "LOST",
          stageId: "st4",
          estimatedValuePaise: 800_000,
          createdAt: "2026-12-05T10:00:00Z",
          wonAt: null,
          updatedAt: "2026-12-08T10:00:00Z",
        },
      ],
      invoices: [
        {
          id: "inv1",
          customerId: "c1",
          customerPhone: "9876543210",
          total: 1_000_000, // ₹10,000 paid
          paidAmount: 1_000_000,
          status: "PAID",
          date: "2026-12-14T10:00:00Z",
        },
        {
          id: "inv_cancelled",
          customerId: "c1",
          customerPhone: "9876543210",
          total: 9_999_999,
          paidAmount: 0,
          status: "CANCELLED",
          date: "2026-12-14T10:00:00Z",
        },
      ],
      orders: [
        {
          id: "ord1",
          customerPhone: "9822334455",
          total: 500_000, // ₹5,000 store order attributed to GBP lead l2
          status: "DELIVERED",
          createdAt: "2026-12-15T10:00:00Z",
        },
      ],
    });

    assert.equal(report.kpis.wonDeals, 2);
    assert.equal(report.kpis.lostDeals, 1);
    assert.equal(report.kpis.winRatePct, 66.7);
    assert.equal(report.kpis.wonDealRevenuePaise, 4_000_000);
    assert.equal(report.kpis.linkedCustomerRevenuePaise, 1_500_000);
    assert.equal(report.kpis.totalAttributedRevenuePaise, 5_500_000);
    assert.equal(report.kpis.topChannel, "WHATSAPP");
    assert.equal(report.kpis.avgCycleDays, 3.5);

    const wa = report.channels.find((c) => c.source === "WHATSAPP")!;
    assert.equal(wa.totalAttributedRevenuePaise, 3_500_000);
    assert.equal(wa.roas, 7); // 35,000 / 5,000
    assert.equal(wa.cacPaise, 500_000);

    const gbp = report.channels.find((c) => c.source === "GBP")!;
    assert.equal(gbp.totalAttributedRevenuePaise, 2_000_000);
    assert.equal(gbp.roas, 10); // 20,000 / 2,000
    assert.equal(gbp.avgCycleDays, 2);
  });

  it("respects rolling window filtering and builds 6-month IST trend", () => {
    const report = buildRevenueAttributionReport({
      window: "30",
      now,
      stages,
      leads: [
        {
          id: "recent",
          name: "Recent Win",
          phone: "+919900112233",
          company: null,
          customerId: null,
          source: "REFERRAL",
          status: "WON",
          stageId: "st3",
          estimatedValuePaise: 1_200_000,
          createdAt: "2026-12-01T10:00:00Z",
          wonAt: "2026-12-10T10:00:00Z",
          updatedAt: "2026-12-10T10:00:00Z",
        },
        {
          id: "old",
          name: "Old Win",
          phone: "+919900112244",
          company: null,
          customerId: null,
          source: "SOCIAL",
          status: "WON",
          stageId: "st3",
          estimatedValuePaise: 9_000_000,
          createdAt: "2026-06-01T10:00:00Z",
          wonAt: "2026-06-05T10:00:00Z",
          updatedAt: "2026-06-05T10:00:00Z",
        },
      ],
      invoices: [],
      orders: [],
    });

    assert.equal(report.kpis.totalLeads, 1);
    assert.equal(report.kpis.wonDealRevenuePaise, 1_200_000);
    assert.equal(report.monthlyTrend.length, 6);
    assert.equal(report.monthlyTrend[5].monthKey, "2026-12");
    assert.equal(report.monthlyTrend[5].wonDealRevenuePaise, 1_200_000);
  });

  it("normalizes invalid channel spend inputs safely", () => {
    const normalized = normalizeChannelSpendConfig({
      spendBySourcePaise: {
        WHATSAPP: -500,
        SOCIAL: 150000.6,
        UNKNOWN: 9999,
      },
    });
    assert.equal(normalized.spendBySourcePaise.WHATSAPP, 0);
    assert.equal(normalized.spendBySourcePaise.SOCIAL, 150001);
    assert.equal(normalized.spendBySourcePaise.GBP, 0);
  });

  it("exports revenue attribution table as valid CSV", () => {
    const report = buildRevenueAttributionReport({
      window: "all",
      now,
      stages,
      leads: [
        {
          id: "l1",
          name: "Test",
          phone: "+919876543210",
          company: null,
          customerId: null,
          source: "WEB_STORE",
          status: "WON",
          stageId: "st3",
          estimatedValuePaise: 500_000,
          createdAt: "2026-12-01T10:00:00Z",
          wonAt: "2026-12-03T10:00:00Z",
          updatedAt: "2026-12-03T10:00:00Z",
        },
      ],
      invoices: [],
      orders: [],
    });

    const csv = formatRevenueAttributionCsv(report);
    assert.ok(csv.includes("Channel,Total Leads,Open Deals,Won Deals"));
    assert.ok(csv.includes("WEB_STORE,1,0,1,0,100,5000.00"));
  });
});
