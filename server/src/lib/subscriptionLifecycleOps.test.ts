import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  advanceDunningState,
  calculateProrationQuote,
  evaluateDunningCase,
  evaluateTrialEligibility,
  formatLifecycleHistoryCsv,
  normalizeLifecycleState,
} from "./subscriptionLifecycleOps.js";

describe("Phase 137: Prorated Upgrades, Downgrades, Trials & Dunning", () => {
  const starter = { code: "STARTER" as const, name: "Starter", monthlyPrice: 99900, annualPrice: 999000, monthlyCredits: 250 };
  const pro = { code: "PROFESSIONAL" as const, name: "Professional", monthlyPrice: 249900, annualPrice: 2499000, monthlyCredits: 1000 };

  it("computes exact integer proration for mid-cycle UPGRADE, DOWNGRADE, and CYCLE_SWITCH", () => {
    const now = new Date("2026-12-16T00:00:00Z");
    const periodStart = new Date("2026-12-01T00:00:00Z");
    const periodEnd = new Date("2026-12-31T00:00:00Z");

    const upgrade = calculateProrationQuote({
      currentPlan: starter,
      currentCycle: "MONTHLY",
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      targetPlan: pro,
      targetCycle: "MONTHLY",
      now,
    });
    assert.equal(upgrade.kind, "UPGRADE");
    assert.equal(upgrade.applyTiming, "IMMEDIATE");
    assert.equal(upgrade.daysRemaining, 15);
    assert.equal(upgrade.unusedCreditPaise, 49950);
    assert.equal(upgrade.netDueNowPaise, 199950);
    assert.equal(upgrade.proratedAiCreditsDelta, 375);

    const downgrade = calculateProrationQuote({
      currentPlan: pro,
      currentCycle: "MONTHLY",
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      targetPlan: starter,
      targetCycle: "MONTHLY",
      now,
    });
    assert.equal(downgrade.kind, "DOWNGRADE");
    assert.equal(downgrade.applyTiming, "PERIOD_END");
    assert.equal(downgrade.netDueNowPaise, 0);
    assert.ok(downgrade.creditCarryoverPaise > 0);

    const cycleSwitch = calculateProrationQuote({
      currentPlan: starter,
      currentCycle: "MONTHLY",
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      targetPlan: starter,
      targetCycle: "ANNUAL",
      now,
    });
    assert.equal(cycleSwitch.kind, "CYCLE_SWITCH");
    assert.equal(cycleSwitch.netDueNowPaise, 999000 - 49950);
  });

  it("enforces 14-day free trial eligibility guardrails", () => {
    const fresh = normalizeLifecycleState(null);
    const ok = evaluateTrialEligibility({ currentPlanCode: "FREE", subscriptionStatus: "ACTIVE", state: fresh });
    assert.equal(ok.eligible, true);
    assert.equal(ok.trialDays, 14);

    const alreadyUsed = normalizeLifecycleState({ trialUsed: true });
    assert.equal(
      evaluateTrialEligibility({ currentPlanCode: "FREE", subscriptionStatus: "ACTIVE", state: alreadyUsed }).eligible,
      false,
    );

    const activeTrial = normalizeLifecycleState({
      trialUsed: true,
      trialPlanCode: "PROFESSIONAL",
      trialEndsAt: new Date(Date.now() + 5 * 86400_000).toISOString(),
    });
    const res = evaluateTrialEligibility({
      currentPlanCode: "PROFESSIONAL",
      subscriptionStatus: "ACTIVE",
      state: activeTrial,
    });
    assert.equal(res.eligible, false);
    assert.equal(res.trialActive, true);
    assert.equal(res.trialDaysRemaining, 5);
  });

  it("escalates dunning through Day 0 -> Day 1 -> Day 3 -> Day 7 and recovers cleanly", () => {
    const t0 = new Date("2026-12-01T00:00:00Z");
    let state = normalizeLifecycleState(null);

    state = advanceDunningState(state, "TRIGGER_FAILURE", { reason: "UPI mandate failed", now: t0 });
    assert.equal(state.dunningStage, "DAY_0_RETRY");
    assert.equal(evaluateDunningCase(state, t0).notificationSeverity, "WARNING");

    state = advanceDunningState(state, "ADVANCE_STAGE", { now: t0 });
    assert.equal(state.dunningStage, "DAY_1_REMINDER");

    state = advanceDunningState(state, "ADVANCE_STAGE", { now: t0 });
    assert.equal(state.dunningStage, "DAY_3_FINAL_WARNING");
    assert.equal(evaluateDunningCase(state, t0).notificationSeverity, "ERROR");

    state = advanceDunningState(state, "ADVANCE_STAGE", { now: t0 });
    assert.equal(state.dunningStage, "DAY_7_PAUSE_DOWNGRADE");
    assert.equal(evaluateDunningCase(state, t0).shouldAutoDowngrade, true);

    state = advanceDunningState(state, "RECOVER", { now: t0 });
    assert.equal(state.dunningStage, "HEALTHY");
    assert.equal(state.dunningAttempts, 0);
  });

  it("neutralizes OWASP CSV formula injection in lifecycle event exports", () => {
    const csv = formatLifecycleHistoryCsv([
      {
        id: "ev1",
        timestamp: "2026-12-18T10:00:00Z",
        event: "PLAN_UPGRADE",
        detail: "=HYPERLINK(\"http://evil\",\"click\")",
        amountPaise: 199950,
        creditsDelta: 375,
        stage: "HEALTHY",
      },
    ]);
    assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"",""click"")"'));
  });
});
