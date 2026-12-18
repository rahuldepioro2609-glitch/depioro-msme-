import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildBillingPortalSnapshot,
  buildCheckoutParityPayload,
  formatBillingPortalSummaryCsv,
} from "./billingPortal.js";
import { normalizeCouponsReferralsState } from "./couponsAndReferrals.js";
import { normalizeLifecycleState } from "./subscriptionLifecycleOps.js";

describe("Phase 139 — billingPortal (Web + Mobile Checkout Parity)", () => {
  it("computes healthy portal snapshot and mobile parity flags", () => {
    const snap = buildBillingPortalSnapshot({
      planCode: "PROFESSIONAL",
      planName: "Professional",
      billingCycle: "ANNUAL",
      subscriptionStatus: "ACTIVE",
      aiCredits: 420,
      monthlyCredits: 500,
      payments: [
        {
          id: "pay_1",
          invoiceNumber: "INV-2026-0001",
          amount: 199_900,
          currency: "INR",
          status: "PAID",
          notes: "Professional Annual",
          createdAt: "2026-12-01T00:00:00.000Z",
        },
      ],
      lifecycle: normalizeLifecycleState({}),
      promos: normalizeCouponsReferralsState({}, "biz_1", "Depioro"),
    });

    assert.equal(snap.healthScore, 100);
    assert.equal(snap.statusLabel, "HEALTHY");
    assert.equal(snap.paidInvoicesCount, 1);
    assert.equal(snap.totalSpentPaise, 199_900);
    assert.equal(snap.mobileParity.checkoutEnabled, true);
    assert.equal(snap.mobileParity.promoRedeemEnabled, true);
  });

  it("reduces portal health score when dunning or low AI credits occur", () => {
    const snap = buildBillingPortalSnapshot({
      planCode: "STARTER",
      planName: "Starter",
      billingCycle: "MONTHLY",
      subscriptionStatus: "PAST_DUE",
      aiCredits: 10,
      monthlyCredits: 200,
      payments: [],
      lifecycle: normalizeLifecycleState({ dunningStage: "DAY_3_FINAL_WARNING" }),
      promos: normalizeCouponsReferralsState({}, "biz_2", "Cafe"),
    });

    assert.equal(snap.statusLabel, "ACTION_REQUIRED");
    assert.ok(snap.healthScore <= 40);
    assert.ok(snap.attentionReasons.length >= 2);
  });

  it("computes GST-inclusive INR checkout parity preview with valid promo discount", () => {
    const promos = normalizeCouponsReferralsState({}, "biz_3", "Salon");
    const preview = buildCheckoutParityPayload({
      planCode: "PROFESSIONAL",
      planName: "Professional",
      billingCycle: "MONTHLY",
      currency: "INR",
      baseAmountMinor: 199_900,
      includedMonthlyCredits: 500,
      promoCode: "GROWTH500",
      promosState: promos,
      sandboxMode: true,
    });

    assert.equal(preview.promoValid, true);
    assert.equal(preview.discountMinor, 50_000);
    assert.equal(preview.netPayableMinor, 149_900);
    assert.equal(preview.taxableAmountMinor + preview.gstAmountMinor, 149_900);
    assert.equal(preview.totalCreditsOnActivation, 500);
  });

  it("neutralizes OWASP formula injection in portal CSV export", () => {
    const snap = buildBillingPortalSnapshot({
      planCode: "FREE",
      planName: "Free",
      billingCycle: "MONTHLY",
      subscriptionStatus: "ACTIVE",
      aiCredits: 50,
      monthlyCredits: 50,
      payments: [
        {
          id: "p1",
          invoiceNumber: "=CMD|' /C calc'!A0",
          amount: 10_000,
          currency: "INR",
          status: "PAID",
          notes: "@malicious",
          createdAt: "2026-12-18T00:00:00.000Z",
        },
      ],
      lifecycle: normalizeLifecycleState({}),
      promos: normalizeCouponsReferralsState({}, "biz_4", "Shop"),
    });

    const csv = formatBillingPortalSummaryCsv(snap);
    assert.ok(csv.includes("\"'=CMD|' /C calc'!A0\""));
    assert.ok(csv.includes("\"'@malicious\""));
  });
});
