import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildGrowthLoopPrompts,
  evaluateActivationDrip,
  ONBOARDING_DRIP_STEPS,
} from "./activationDrip.js";

describe("activationDrip (P197)", () => {
  it("selects the earliest incomplete, unsent drip step within signup window", () => {
    const first = evaluateActivationDrip({
      daysSinceSignup: 4,
      profileComplete: true,
      googleConnected: false,
      firstPostCreated: false,
      firstReviewLinkShared: false,
      firstWhatsappSent: false,
      sentStepIds: ["day1_google"],
    });

    assert.equal(first.completedCount, 1);
    assert.equal(first.totalCount, ONBOARDING_DRIP_STEPS.length);
    assert.equal(first.completionPct, 20);
    assert.equal(first.nextDueStep?.id, "day3_post");

    const allDone = evaluateActivationDrip({
      daysSinceSignup: 30,
      profileComplete: true,
      googleConnected: true,
      firstPostCreated: true,
      firstReviewLinkShared: true,
      firstWhatsappSent: true,
    });
    assert.equal(allDone.completionPct, 100);
    assert.equal(allDone.nextDueStep, null);
  });

  it("returns contextual in-app growth loop prompts based on achieved milestones", () => {
    const prompts = buildGrowthLoopPrompts({
      daysSinceSignup: 10,
      profileComplete: true,
      googleConnected: true,
      firstPostCreated: true,
      firstReviewLinkShared: false,
      firstWhatsappSent: true,
    });

    const ids = prompts.map((p) => p.id);
    assert.deepEqual(ids, [
      "loop_referral_invite",
      "loop_qr_standee",
      "loop_storefront_share",
    ]);
  });
});
