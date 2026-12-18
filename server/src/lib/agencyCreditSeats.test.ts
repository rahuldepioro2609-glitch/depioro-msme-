import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateSeatBillingSummary,
  formatCreditSeatsAuditCsv,
  normalizeAgencyCreditSeatsState,
  validateCreditTransfer,
} from "./agencyCreditSeats.js";

describe("Phase 147 — Agency Sub-Account Credit Allocation & Seat Billing", () => {
  it("validates credit transfers with strict tenant isolation, self-transfer block, and balance checks", () => {
    const accessible = new Set(["biz_agency", "biz_sub_1"]);

    const forbidden = validateCreditTransfer({
      sourceBusinessId: "biz_agency",
      targetBusinessId: "biz_foreign",
      amount: 50,
      sourceBalance: 200,
      accessibleBusinessIds: accessible,
    });
    assert.equal(forbidden.valid, false);
    assert.equal(forbidden.code, "TENANT_FORBIDDEN");

    const self = validateCreditTransfer({
      sourceBusinessId: "biz_agency",
      targetBusinessId: "biz_agency",
      amount: 50,
      sourceBalance: 200,
      accessibleBusinessIds: accessible,
    });
    assert.equal(self.valid, false);
    assert.equal(self.code, "SELF_TRANSFER");

    const insufficient = validateCreditTransfer({
      sourceBusinessId: "biz_agency",
      targetBusinessId: "biz_sub_1",
      amount: 250,
      sourceBalance: 200,
      accessibleBusinessIds: accessible,
    });
    assert.equal(insufficient.valid, false);
    assert.equal(insufficient.code, "INSUFFICIENT_CREDITS");

    const ok = validateCreditTransfer({
      sourceBusinessId: "biz_agency",
      targetBusinessId: "biz_sub_1",
      amount: 100,
      sourceBalance: 200,
      accessibleBusinessIds: accessible,
    });
    assert.equal(ok.valid, true);
    assert.equal(ok.code, "OK");
  });

  it("computes seat billing, included-seat waiver, wholesale vs retail gross margin, and low-credit alerts", () => {
    const state = normalizeAgencyCreditSeatsState({
      policy: {
        includedSeats: 1,
        lowCreditThreshold: 30,
      },
      assignments: {
        biz_sub_1: {
          businessId: "biz_sub_1",
          seatTier: "STARTER_SEAT",
          monthlyCreditCap: 100,
          customRetailPaise: null,
          billingActive: true,
        },
        biz_sub_2: {
          businessId: "biz_sub_2",
          seatTier: "GROWTH_SEAT",
          monthlyCreditCap: 300,
          customRetailPaise: 350_000,
          billingActive: true,
        },
      },
      transfers: [
        {
          id: "xfr_1",
          timestamp: "2026-12-18T10:00:00.000Z",
          direction: "ALLOCATE",
          sourceBusinessId: "biz_agency",
          sourceBusinessName: "Apex Agency",
          targetBusinessId: "biz_sub_1",
          targetBusinessName: "Branch One",
          amount: 120,
          actorName: "Rahul",
          note: "Monthly top-up",
        },
      ],
    });

    const summary = calculateSeatBillingSummary(
      [
        {
          businessId: "biz_agency",
          name: "Apex Agency",
          city: "Indore",
          groupName: "HQ",
          planCode: "AGENCY",
          aiCredits: 1000,
          isMasterWorkspace: true,
        },
        {
          businessId: "biz_sub_1",
          name: "Branch One",
          city: "Indore",
          groupName: "MP",
          planCode: "FREE",
          aiCredits: 20,
          isMasterWorkspace: false,
        },
        {
          businessId: "biz_sub_2",
          name: "Branch Two",
          city: "Bhopal",
          groupName: "MP",
          planCode: "PRO",
          aiCredits: 150,
          isMasterWorkspace: false,
        },
      ],
      state,
    );

    assert.equal(summary.masterWorkspaceCredits, 1000);
    assert.equal(summary.subAccountTotalCredits, 170);
    assert.equal(summary.activeBillableSeats, 2);
    assert.equal(summary.overageSeats, 1);
    assert.equal(summary.lowCreditSubAccounts, 1);
    // 1 included seat waives cheapest wholesale (49,900), leaving 99,900 wholesale
    assert.equal(summary.monthlyWholesaleCostPaise, 99_900);
    // Retail = 149,900 + 350,000 = 499,900
    assert.equal(summary.monthlyClientBillablePaise, 499_900);
    assert.equal(summary.monthlyGrossMarginPaise, 400_000);
    assert.equal(summary.grossMarginPct, 80);
    assert.equal(summary.totalCreditsAllocated, 120);
  });

  it("normalizes out-of-range policy values and unknown seat tiers safely", () => {
    const normalized = normalizeAgencyCreditSeatsState({
      policy: {
        includedSeats: -10,
        lowCreditThreshold: 999_999,
      },
      assignments: {
        biz_x: {
          seatTier: "INVALID_TIER",
          monthlyCreditCap: -5,
          billingActive: true,
        },
      },
    });
    assert.equal(normalized.policy.includedSeats, 0);
    assert.equal(normalized.policy.lowCreditThreshold, 50_000);
    assert.equal(normalized.assignments.biz_x.seatTier, "STARTER_SEAT");
    assert.equal(normalized.assignments.biz_x.monthlyCreditCap, 0);
  });

  it("exports OWASP formula-safe CSV neutralizing spreadsheet injection prefixes", () => {
    const state = normalizeAgencyCreditSeatsState({
      transfers: [
        {
          id: "xfr_evil",
          timestamp: "2026-12-18T10:00:00.000Z",
          direction: "ALLOCATE",
          sourceBusinessId: "biz_agency",
          sourceBusinessName: "=CMD|'/C calc'!A0",
          targetBusinessId: "biz_sub_1",
          targetBusinessName: "Safe Branch",
          amount: 50,
          actorName: "@admin",
          note: "+SUM(A1:A5)",
        },
      ],
    });
    const summary = calculateSeatBillingSummary([], state);
    const csv = formatCreditSeatsAuditCsv(summary, state.transfers);
    assert.ok(csv.includes("'=CMD"));
    assert.ok(csv.includes("'+SUM(A1:A5)"));
    assert.ok(!csv.includes(",=CMD"));
  });
});
