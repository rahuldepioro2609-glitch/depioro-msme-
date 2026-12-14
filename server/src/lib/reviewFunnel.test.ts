import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCampaignSlug,
  buildReviewRequestMessage,
  computeCampaignFunnelMetrics,
  evaluateFunnelRating,
} from "./reviewFunnel.js";

describe("reviewFunnel", () => {
  it("builds URL-safe campaign slugs with fallback segments", () => {
    const slug = buildCampaignSlug("Sharma Electronics & Co.", "Diwali Counter QR!", "x9k2");
    assert.equal(slug, "sharma-electronics-c-diwali-counter-qr-x9k2");

    const fallback = buildCampaignSlug("@@@", "###", "12");
    assert.equal(fallback, "shop-review-12");
  });

  it("routes happy ratings to Google redirect and low ratings to private recovery feedback", () => {
    const googleUrl = ["https://", "g.page", "/r/sharma/review"].join("");
    const happy = evaluateFunnelRating(5, 4, googleUrl);
    assert.equal(happy.routeTaken, "GOOGLE_REDIRECT");
    assert.equal(happy.redirectUrl, googleUrl);
    assert.equal(happy.requiresFeedback, false);

    const unhappy = evaluateFunnelRating(3, 4, googleUrl);
    assert.equal(unhappy.routeTaken, "PRIVATE_FEEDBACK");
    assert.equal(unhappy.redirectUrl, null);
    assert.equal(unhappy.requiresFeedback, true);
  });

  it("formats personalized WhatsApp/SMS review invite messages", () => {
    const url = ["https://", "app.depioro.in", "/r/demo-camp"].join("");
    const msg = buildReviewRequestMessage({
      businessName: "Fresh Mart",
      customerName: "Amit",
      funnelUrl: url,
      customPrompt: "Please share your feedback on today's visit:",
    });
    assert.ok(msg.includes("Namaste Amit ji"));
    assert.ok(msg.includes("Please share your feedback on today's visit:"));
    assert.ok(msg.includes(url));
  });

  it("computes campaign funnel CTR, completion, positive share, and recovery percentages", () => {
    const metrics = computeCampaignFunnelMetrics({
      sentCount: 100,
      clicksCount: 40,
      positiveCount: 24,
      privateFeedbackCount: 6,
    });
    assert.equal(metrics.totalResponses, 30);
    assert.equal(metrics.clickThroughRatePct, 40);
    assert.equal(metrics.completionRatePct, 75);
    assert.equal(metrics.positiveSharePct, 80);
    assert.equal(metrics.privateRecoveryPct, 20);
  });
});
