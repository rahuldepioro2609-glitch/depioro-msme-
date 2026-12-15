import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCommunicationAnalyticsReport, formatCommAnalyticsCsv } from "./communicationAnalytics.js";

describe("Phase 98 — Communication Delivery Analytics & Broadcast ROI", () => {
  const now = new Date("2026-06-15T10:00:00.000Z");

  it("computes delivery funnel, automated share, and period-over-period deltas", () => {
    const report = buildCommunicationAnalyticsReport({
      days: 30,
      now,
      messages: [
        { channel: "WHATSAPP", kind: "CAMPAIGN", status: "READ", to: "+919876543210", campaignId: "c1", automated: false, createdAt: "2026-06-10T09:00:00.000Z" },
        { channel: "WHATSAPP", kind: "TRANSACTIONAL_ORDER_CONFIRMED", status: "DELIVERED", to: "+919876543211", campaignId: null, automated: true, createdAt: "2026-06-11T09:00:00.000Z" },
        { channel: "SMS", kind: "FALLBACK_TEST", status: "SENT", to: "+919876543212", campaignId: null, automated: true, createdAt: "2026-06-12T09:00:00.000Z" },
        { channel: "WHATSAPP", kind: "CAMPAIGN", status: "FAILED", to: "+919876543213", campaignId: "c1", automated: false, createdAt: "2026-06-12T10:00:00.000Z" },
        { channel: "WHATSAPP", kind: "INBOUND", status: "DELIVERED", to: "+919876543210", campaignId: null, automated: false, createdAt: "2026-06-12T11:00:00.000Z" },
        // Previous 30d window
        { channel: "WHATSAPP", kind: "CAMPAIGN", status: "SENT", to: "+919876543210", campaignId: null, automated: false, createdAt: "2026-05-05T10:00:00.000Z" },
        { channel: "WHATSAPP", kind: "CAMPAIGN", status: "SENT", to: "+919876543211", campaignId: null, automated: false, createdAt: "2026-05-06T10:00:00.000Z" },
      ],
      campaigns: [],
      orders: [],
    });

    assert.equal(report.summary.totalOutbound, 4);
    assert.equal(report.summary.deliveredCount, 3);
    assert.equal(report.summary.readCount, 1);
    assert.equal(report.summary.failedCount, 1);
    assert.equal(report.summary.inboundReplies, 1);
    assert.equal(report.summary.deliveryRatePct, 75);
    assert.equal(report.summary.automatedSharePct, 50);
    assert.equal(report.summary.outboundDeltaPct, 100); // 4 vs 2
    assert.equal(report.funnel.length, 5);
  });

  it("attributes non-cancelled orders to contacted phones and calculates campaign ROI", () => {
    const report = buildCommunicationAnalyticsReport({
      days: 30,
      now,
      messages: [
        { channel: "WHATSAPP", kind: "CAMPAIGN", status: "SENT", to: "+919876543210", campaignId: "c1", automated: false, createdAt: "2026-06-10T09:00:00.000Z" },
        { channel: "WHATSAPP", kind: "CAMPAIGN", status: "SENT", to: "+919876543211", campaignId: "c1", automated: false, createdAt: "2026-06-10T09:05:00.000Z" },
      ],
      campaigns: [
        { id: "c1", name: "Monsoon Sale", channel: "WHATSAPP", status: "SENT", sentCount: 2, failedCount: 0, sentAt: "2026-06-10T09:00:00.000Z", createdAt: "2026-06-10T08:50:00.000Z" },
      ],
      orders: [
        { id: "o1", customerPhone: "9876543210", total: 90_000, status: "DELIVERED", createdAt: "2026-06-11T12:00:00.000Z" },
        { id: "o2", customerPhone: "9876543211", total: 50_000, status: "CANCELLED", createdAt: "2026-06-11T13:00:00.000Z" },
      ],
    });

    assert.equal(report.summary.attributedOrdersCount, 1);
    assert.equal(report.summary.attributedRevenuePaise, 90_000);
    assert.equal(report.summary.estimatedSpendPaise, 90); // 2 * 45p
    assert.equal(report.summary.roiMultiple, 1000);
    assert.equal(report.campaignRoi[0].attributedOrders, 1);
    assert.equal(report.campaignRoi[0].attributedRevenuePaise, 90_000);
  });

  it("groups channel and kind breakdowns with IST daily series", () => {
    const report = buildCommunicationAnalyticsReport({
      days: 7,
      now,
      messages: [
        { channel: "WHATSAPP", kind: "TRANSACTIONAL_INVOICE_ISSUED", status: "SENT", to: "+919876543210", campaignId: null, automated: true, createdAt: "2026-06-14T20:00:00.000Z" }, // 2026-06-15 IST
        { channel: "CALL", kind: "FALLBACK_RETRY", status: "SENT", to: "+919876543210", campaignId: null, automated: true, createdAt: "2026-06-14T20:05:00.000Z" },
      ],
      campaigns: [],
      orders: [],
    });

    assert.equal(report.byChannel.length, 2);
    assert.equal(report.byKind[0].total, 1);
    assert.equal(report.dailySeries[0].dateIst, "2026-06-15");
    assert.equal(report.dailySeries[0].outbound, 2);
  });

  it("neutralizes OWASP formula injection in CSV export", () => {
    const report = buildCommunicationAnalyticsReport({
      days: 30,
      now,
      messages: [],
      campaigns: [
        { id: "c1", name: "=CMD('calc')", channel: "WHATSAPP", status: "SENT", sentCount: 5, failedCount: 0, sentAt: "2026-06-10T09:00:00.000Z", createdAt: "2026-06-10T08:00:00.000Z" },
      ],
      orders: [],
    });

    const csv = formatCommAnalyticsCsv(report);
    assert.ok(csv.includes("\"'=CMD('calc')\""));
  });
});
