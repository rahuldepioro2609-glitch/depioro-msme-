import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatGbpCatalogCsv } from "./gbpCatalog.js";
import { consumeGbpStateNonce, createGbpOAuthState, verifyGbpOAuthState } from "./gbpLifecycle.js";
import { inspectImageBuffer } from "./gbpMedia.js";
import { aggregatePortfolioHealth, buildIndianCitationChecklist, evaluateLocationHealth } from "./gbpMonitor.js";
import { buildGbpLocalPostPayload } from "./gbpPosts.js";
import { getGbpEcosystemPosture } from "./gbpPosture.js";
import { computeGbpProfileDrift, evaluateGbpCompleteness } from "./gbpProfileSync.js";

function makeMinimalPng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

describe("Stage 05 GBP ecosystem verification and posture suite", () => {
  it("reports complete built-in GBP ecosystem posture controls and invariants", () => {
    const posture = getGbpEcosystemPosture();
    assert.equal(posture.maxScore, 100);
    assert.ok(posture.score >= 90);
    assert.equal(posture.controls.oauthSingleUseNonceAndEncryption, true);
    assert.equal(posture.controls.rbacAndAuditLogging, true);
    assert.equal(posture.controls.profileCompletenessAndNapDrift, true);
    assert.equal(posture.controls.categoryOptimizerAndHolidayHours, true);
    assert.equal(posture.controls.structuredPostsAndRetryQueue, true);
    assert.equal(posture.controls.mediaMagicByteAndResolutionGuard, true);
    assert.equal(posture.controls.qaManagerAndFaqKnowledgeSync, true);
    assert.equal(posture.controls.insightsPeriodComparisonAndCsv, true);
    assert.equal(posture.controls.catalogServiceSyncAndReadiness, true);
    assert.equal(posture.controls.multiLocationHealthAndCitations, true);
    assert.equal(posture.summary.pillarsCount, 10);
    assert.equal(posture.summary.maxCatalogSyncItems, 40);
    assert.equal(posture.summary.citationDirectoriesCount, 6);
  });

  it("enforces single-use HMAC OAuth state nonce and rejects replays or tampering", async () => {
    const { state } = createGbpOAuthState("biz-stage5", "user-stage5");
    const parsed = verifyGbpOAuthState(state);
    assert.ok(parsed);
    assert.equal(parsed.bid, "biz-stage5");
    assert.equal(parsed.uid, "user-stage5");

    const firstUse = await consumeGbpStateNonce(parsed.nonce);
    const replayUse = await consumeGbpStateNonce(parsed.nonce);
    assert.equal(firstUse, true);
    assert.equal(replayUse, false);

    // Tampered signature must fail verification
    const tampered = `${state.slice(0, -2)}xx`;
    assert.equal(verifyGbpOAuthState(tampered), null);
  });

  it("verifies cross-module GBP safety: NAP drift, structured OFFER post, PNG magic-byte check, and formula-safe CSV", () => {
    const storeUrl = ["https", "://", "depioro.example", "/s/kirana"].join("");
    const completeness = evaluateGbpCompleteness({
      title: "Indore Kirana",
      primaryCategory: "Grocery Store",
      phone: "+91 98260 12345",
      address: "Vijay Nagar, Indore 452010",
      websiteUri: storeUrl,
      description:
        "Fresh daily groceries, organic grains, and same-day home delivery across Vijay Nagar, Indore with instant UPI checkout.",
      hasHours: true,
    });
    assert.equal(completeness.score, 100);

    const drift = computeGbpProfileDrift(
      {
        name: "Indore Kirana",
        category: "Grocery Store",
        phone: "+91 98260 99999",
        websiteUrl: storeUrl,
        description: null,
        address: "Vijay Nagar",
        city: "Indore",
        pincode: "452010",
        businessHours: null,
      },
      {
        location: "locations/123",
        title: "Indore Kirana",
        primaryCategory: "Grocery Store",
        additionalCategories: [],
        phone: "+91 98260 12345",
        websiteUri: storeUrl,
        description: null,
        address: "Vijay Nagar",
        city: "Indore",
        pincode: "452010",
        hasHours: true,
        hoursDaysCount: 7,
        placeId: null,
        mapsUri: null,
        newReviewUri: null,
      },
    );
    assert.equal(drift.driftCount, 1);

    const postPayload = buildGbpLocalPostPayload({
      summary: "Flat 15% off on festival hampers!",
      topicType: "OFFER",
      offerTitle: "Diwali Special",
      couponCode: "DIWALI15",
      ctaType: "SHOP",
      ctaUrl: storeUrl,
    });
    assert.equal(postPayload.topicType, "OFFER");
    assert.equal((postPayload.offer as { couponCode?: string } | undefined)?.couponCode, "DIWALI15");
    assert.equal((postPayload.callToAction as { actionType?: string } | undefined)?.actionType, "SHOP");

    const imgCheck = inspectImageBuffer(makeMinimalPng(800, 800));
    assert.ok(imgCheck);
    assert.equal(imgCheck.detectedFormat, "png");
    assert.equal(imgCheck.width, 800);

    const csv = formatGbpCatalogCsv(
      [{ id: "p1", name: "=HYPERLINK(1)", category: "Grocery", description: "Test", price: 10000, imageUrl: null }],
      storeUrl,
    );
    assert.ok(csv.includes("'=HYPERLINK(1)"));
  });

  it("integrates multi-location health rollup with Indian local citation readiness", () => {
    const branchA = evaluateLocationHealth({
      id: "b1",
      name: "Apex Dental",
      branchLabel: "Indore Central",
      city: "Indore",
      phone: "+91 98260 55555",
      address: "MG Road",
      category: "Dentist",
      hasRefreshToken: true,
      gbpLocation: "locations/111",
      hasBusinessHours: true,
      specialHoursCount: 1,
      recentPosts30d: 2,
      failedPosts: 0,
      mediaCount: 4,
      failedMedia: 0,
      unansweredQuestions: 0,
      totalReviews: 10,
      unrepliedReviews: 0,
      activeProducts: 8,
    });
    const { portfolio } = aggregatePortfolioHealth([branchA]);
    assert.equal(portfolio.healthyCount, 1);
    assert.equal(portfolio.criticalAlerts, 0);

    const citations = buildIndianCitationChecklist({
      name: "Apex Dental",
      phone: "+91 98260 55555",
      address: "MG Road",
      city: "Indore",
      pincode: "452001",
      category: "Dentist",
      storeUrl: ["https", "://", "depioro.example", "/s/apex"].join(""),
      gbpConnected: true,
      hasGoogleMapsUrl: true,
      hasWhatsappNumber: true,
    });
    assert.equal(citations.napReady, true);
    assert.equal(citations.directories.length, 6);
  });
});
