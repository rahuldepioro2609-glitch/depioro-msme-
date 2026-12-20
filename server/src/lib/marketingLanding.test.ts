import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LANDING_FAQS, LANDING_TOUR_STEPS, validateLandingCatalog } from "./marketingLanding.js";

describe("marketingLanding (P196)", () => {
  it("validates complete product tour steps and unique identifiers", () => {
    const result = validateLandingCatalog();
    assert.equal(result.valid, true);
    assert.deepEqual(result.issues, []);
    assert.equal(LANDING_TOUR_STEPS.length, 5);
  });

  it("provides at least four non-empty onboarding FAQs", () => {
    assert.ok(LANDING_FAQS.length >= 4);
    for (const faq of LANDING_FAQS) {
      assert.ok(faq.question.length > 10);
      assert.ok(faq.answer.length > 20);
    }
  });
});
