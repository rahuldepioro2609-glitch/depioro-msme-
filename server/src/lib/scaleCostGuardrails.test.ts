import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateTenantScaleGuardrail, SCALE_GUARDRAILS_5K } from "./scaleCostGuardrails.js";

describe("scaleCostGuardrails", () => {
  it("allows traffic within 5000+ user plan limits and respects bonus top-up credits", () => {
    const decision = evaluateTenantScaleGuardrail({
      planCode: "STARTER",
      creditsUsedThisMonth: 590,
      bonusCreditsAvailable: 100,
      aiRequestsLastMinute: 5,
      apiRequestsLastMinute: 60,
      requestedAiCredits: 2,
    });

    assert.equal(SCALE_GUARDRAILS_5K.STARTER.monthlyAiCredits, 600);
    assert.equal(decision.allowed, true);
    assert.equal(decision.reason, "OK");
    assert.equal(decision.remainingCredits, 110);
  });

  it("blocks API floods, AI bursts, and exhausted monthly credit budgets", () => {
    const apiBurst = evaluateTenantScaleGuardrail({
      planCode: "FREE",
      creditsUsedThisMonth: 0,
      aiRequestsLastMinute: 0,
      apiRequestsLastMinute: 40,
    });
    assert.equal(apiBurst.allowed, false);
    assert.equal(apiBurst.reason, "API_RATE_LIMITED");
    assert.equal(apiBurst.retryAfterSeconds, 60);

    const aiBurst = evaluateTenantScaleGuardrail({
      planCode: "STARTER",
      creditsUsedThisMonth: 10,
      aiRequestsLastMinute: 12,
      apiRequestsLastMinute: 20,
      requestedAiCredits: 2,
    });
    assert.equal(aiBurst.allowed, false);
    assert.equal(aiBurst.reason, "AI_RATE_LIMITED");

    const depleted = evaluateTenantScaleGuardrail({
      planCode: "STARTER",
      creditsUsedThisMonth: 600,
      aiRequestsLastMinute: 1,
      apiRequestsLastMinute: 10,
      requestedAiCredits: 2,
    });
    assert.equal(depleted.allowed, false);
    assert.equal(depleted.reason, "AI_CREDITS_EXHAUSTED");
    assert.equal(depleted.remainingCredits, 0);
  });
});
