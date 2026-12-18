import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeRecoverySummary,
  detectLowRatingSignals,
  formatRecoveryCsv,
  generateRecoveryCouponCode,
  normalizeRecoveryConfig,
} from "./lowRatingRecovery.js";

describe("Phase 117 — Automated Low-Rating Recovery Workflow", () => {
  it("detects low-rating signals across Google reviews and unresolved funnel responses with SLA breach status", () => {
    const cfg = normalizeRecoveryConfig({ starThreshold: 3, slaHours: 4, discountPct: 20 });
    const now = new Date("2026-12-18T12:00:00.000Z");

    const signals = detectLowRatingSignals({
      config: cfg,
      businessName: "Kaveri Sweets",
      businessPhone: "+919876543210",
      now,
      googleReviews: [
        {
          id: "rev_low",
          author: "Rohit",
          rating: 2,
          text: "Delivery was late",
          reviewedAt: "2026-12-18T06:00:00.000Z", // 6h ago -> SLA breached
          createdAt: "2026-12-18T06:00:00.000Z",
        },
        {
          id: "rev_high",
          author: "Sneha",
          rating: 5,
          text: "Amazing!",
          reviewedAt: "2026-12-18T10:00:00.000Z",
          createdAt: "2026-12-18T10:00:00.000Z",
        },
      ],
      funnelResponses: [
        {
          id: "fun_low",
          customerName: "Anil",
          customerPhone: "+919999988888",
          rating: 1,
          feedbackText: "Packaging issue",
          resolved: false,
          createdAt: "2026-12-18T11:00:00.000Z", // 1h ago -> within SLA
        },
        {
          id: "fun_done",
          customerName: "Pooja",
          customerPhone: "+919999977777",
          rating: 2,
          feedbackText: "Fixed",
          resolved: true,
          createdAt: "2026-12-18T01:00:00.000Z",
        },
      ],
    });

    assert.equal(signals.length, 2);
    assert.equal(signals[0].source, "GOOGLE_REVIEW");
    assert.equal(signals[0].slaBreached, true);
    assert.match(signals[0].renderedMessage, /Kaveri Sweets/);
    assert.match(signals[0].renderedMessage, /20% OFF/);
    assert.equal(signals[1].source, "REVIEW_FUNNEL");
    assert.equal(signals[1].slaBreached, false);
  });

  it("skips already-recovered signal keys and generates deterministic coupon codes", () => {
    const code1 = generateRecoveryCouponCode("sorry", "funnel:abc");
    const code2 = generateRecoveryCouponCode("SORRY!", "funnel:abc");
    assert.equal(code1, code2);
    assert.match(code1, /^SORRY-[A-Z0-9]{5}$/);

    const cfg = normalizeRecoveryConfig({ recoveredKeys: ["funnel:abc"] });
    const signals = detectLowRatingSignals({
      config: cfg,
      businessName: "Test Shop",
      googleReviews: [],
      funnelResponses: [
        {
          id: "abc",
          customerName: "Vikram",
          customerPhone: "+919876500000",
          rating: 2,
          feedbackText: "Cold food",
          resolved: false,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    assert.equal(signals.length, 0);
  });

  it("computes recovery summary KPIs accurately", () => {
    const cfg = normalizeRecoveryConfig({
      cases: [
        {
          id: "c1",
          signalKey: "funnel:1",
          source: "REVIEW_FUNNEL",
          sourceId: "1",
          customerName: "A",
          customerPhone: "+919800000001",
          rating: 2,
          feedbackText: "Late",
          couponCode: "SORRY-AAAAA",
          messageSent: "Sorry",
          status: "RESOLVED",
          slaBreached: false,
          createdAt: "2026-12-18T00:00:00.000Z",
          resolvedAt: "2026-12-18T01:00:00.000Z",
        },
        {
          id: "c2",
          signalKey: "review:2",
          source: "GOOGLE_REVIEW",
          sourceId: "2",
          customerName: "B",
          customerPhone: null,
          rating: 1,
          feedbackText: "Rude",
          couponCode: null,
          messageSent: null,
          status: "OPEN",
          slaBreached: true,
          createdAt: "2026-12-18T00:00:00.000Z",
          resolvedAt: null,
        },
      ],
    });
    const summary = computeRecoverySummary(cfg, []);
    assert.equal(summary.openCases, 1);
    assert.equal(summary.resolvedCases, 1);
    assert.equal(summary.couponsIssued, 1);
    assert.equal(summary.recoveryRatePct, 50);
  });

  it("neutralizes OWASP formula injection in recovery CSV export", () => {
    const csv = formatRecoveryCsv([
      {
        id: "c_1",
        signalKey: "funnel:1",
        source: "REVIEW_FUNNEL",
        sourceId: "1",
        customerName: "=cmd|' /C calc'!A0",
        customerPhone: "+919876543210",
        rating: 1,
        feedbackText: "@bad",
        couponCode: "SORRY-12345",
        messageSent: "Sorry",
        status: "CONTACTED",
        slaBreached: true,
        resolutionNote: "+resolved",
        createdAt: "2026-12-18T06:00:00.000Z",
        resolvedAt: null,
      },
    ]);
    assert.match(csv, /"'=cmd/);
    assert.match(csv, /"'@bad"/);
    assert.match(csv, /"'\+resolved"/);
  });
});
