import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatCouponsReferralsCsv,
  generateBusinessReferralCode,
  normalizeCouponsReferralsState,
  validateAndPriceCoupon,
} from "./couponsAndReferrals.js";

describe("Phase 138 — couponsAndReferrals", () => {
  it("generates deterministic workspace referral codes and starter coupons", () => {
    const codeA = generateBusinessReferralCode("biz_123456", "Depioro Cafe");
    const codeB = generateBusinessReferralCode("biz_123456", "Depioro Cafe");
    assert.equal(codeA, codeB);
    assert.ok(codeA.startsWith("DEP-DEP"));

    const state = normalizeCouponsReferralsState({}, "biz_123456", "Depioro Cafe");
    assert.ok(state.coupons.length >= 4);
    assert.ok(state.coupons.some((c) => c.code === "WELCOME20"));
    assert.ok(state.coupons.some((c) => c.code === "BONUS150"));
  });

  it("applies percentage caps, flat discounts, and bonus credit promos with exact minor-unit math", () => {
    const state = normalizeCouponsReferralsState({}, "biz_1", "Sharma Store");

    const pctCapped = validateAndPriceCoupon({
      code: "welcome20",
      planCode: "BUSINESS",
      billingCycle: "ANNUAL",
      amountPaise: 1_000_000,
      state,
    });
    assert.equal(pctCapped.valid, true);
    assert.equal(pctCapped.discountPaise, 100_000);
    assert.equal(pctCapped.finalAmountPaise, 900_000);

    const flat = validateAndPriceCoupon({
      code: "GROWTH500",
      planCode: "PROFESSIONAL",
      billingCycle: "MONTHLY",
      amountPaise: 199_900,
      state,
    });
    assert.equal(flat.valid, true);
    assert.equal(flat.discountPaise, 50_000);
    assert.equal(flat.finalAmountPaise, 149_900);

    const bonus = validateAndPriceCoupon({
      code: "BONUS150",
      planCode: "FREE",
      billingCycle: "MONTHLY",
      amountPaise: 0,
      state,
    });
    assert.equal(bonus.valid, true);
    assert.equal(bonus.bonusCredits, 150);
    assert.equal(bonus.discountPaise, 0);
  });

  it("enforces cycle, plan, minimum amount, expiry, and duplicate redemption guardrails", () => {
    const state = normalizeCouponsReferralsState(
      {
        redeemedCodes: ["WELCOME20"],
        coupons: [
          {
            code: "EXPIRED10",
            label: "Old promo",
            kind: "PERCENT",
            value: 10,
            maxDiscountPaise: 50_000,
            minAmountPaise: 0,
            applicablePlans: ["STARTER"],
            applicableCycles: ["MONTHLY"],
            expiresAt: "2020-01-01T00:00:00.000Z",
            maxRedemptions: 10,
            redemptionsCount: 0,
            active: true,
            system: false,
          },
        ],
      },
      "biz_2",
      "Apex Gym",
    );

    assert.equal(
      validateAndPriceCoupon({
        code: "WELCOME20",
        planCode: "STARTER",
        billingCycle: "MONTHLY",
        amountPaise: 99_900,
        state,
      }).valid,
      false,
    );
    assert.equal(
      validateAndPriceCoupon({
        code: "ANNUALSAVE15",
        planCode: "STARTER",
        billingCycle: "MONTHLY",
        amountPaise: 150_000,
        state,
      }).valid,
      false,
    );
    assert.equal(
      validateAndPriceCoupon({
        code: "GROWTH500",
        planCode: "STARTER",
        billingCycle: "MONTHLY",
        amountPaise: 199_900,
        state,
      }).valid,
      false,
    );
    assert.equal(
      validateAndPriceCoupon({
        code: "EXPIRED10",
        planCode: "STARTER",
        billingCycle: "MONTHLY",
        amountPaise: 99_900,
        state,
      }).valid,
      false,
    );
  });

  it("neutralizes OWASP formula injection cells in CSV export", () => {
    const csv = formatCouponsReferralsCsv(
      [
        {
          id: "r1",
          code: "=SUM(A1:A2)",
          label: "@evil",
          planCode: "STARTER",
          billingCycle: "MONTHLY",
          originalAmountPaise: 99_900,
          discountPaise: 10_000,
          finalAmountPaise: 89_900,
          bonusCreditsGranted: 0,
          redeemedAt: "2026-12-18T00:00:00.000Z",
        },
      ],
      [
        {
          id: "ref1",
          referralCode: "DEP-ABC12345",
          direction: "SENT",
          counterpartyLabel: "+CMD|' /C calc'!A0",
          creditsAwarded: 200,
          status: "CREDITED",
          createdAt: "2026-12-18T00:00:00.000Z",
        },
      ],
    );
    assert.ok(csv.includes("\"'=SUM(A1:A2)\""));
    assert.ok(csv.includes("\"'@evil\""));
    assert.ok(csv.includes("\"'+CMD|' /C calc'!A0\""));
  });
});
