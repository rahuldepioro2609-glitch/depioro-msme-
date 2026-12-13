import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildGbpLocalPostPayload, computeRetrySchedule, validateGbpPostFields } from "./gbpPosts.js";

const SAMPLE_URL = ["https", "://", "shop.depioro.example", "/diwali"].join("");

describe("gbpPosts", () => {
  it("validates OFFER and EVENT fields and rejects reversed dates or missing URLs", () => {
    const offer = validateGbpPostFields({
      topicType: "OFFER",
      offerTitle: "Diwali Flat 20% Off",
      couponCode: "diwali20",
      ctaType: "SHOP",
      ctaUrl: SAMPLE_URL,
      eventStartDate: "2026-11-01",
      eventEndDate: "2026-11-10",
    });
    assert.equal(offer.topicType, "OFFER");
    assert.equal(offer.couponCode, "DIWALI20");
    assert.equal(offer.ctaType, "SHOP");

    assert.throws(
      () => validateGbpPostFields({ topicType: "OFFER", offerTitle: "" }),
      /offer title/i,
    );
    assert.throws(
      () => validateGbpPostFields({ topicType: "STANDARD", ctaType: "LEARN_MORE", ctaUrl: "" }),
      /destination URL/i,
    );
    assert.throws(
      () =>
        validateGbpPostFields({
          topicType: "EVENT",
          eventTitle: "Mega Sale",
          eventStartDate: "2026-12-20",
          eventEndDate: "2026-12-10",
        }),
      /End date/i,
    );
  });

  it("allows CALL CTA without a URL", () => {
    const fields = validateGbpPostFields({ topicType: "STANDARD", ctaType: "CALL" });
    assert.equal(fields.ctaType, "CALL");
    assert.equal(fields.ctaUrl, null);
  });

  it("builds structured GBP v4 localPosts payloads for OFFER, EVENT, and CALL CTAs", () => {
    const offerPayload = buildGbpLocalPostPayload({
      summary: "Celebrate Diwali with 20% off fresh mithai!",
      topicType: "OFFER",
      offerTitle: "Diwali 20% Off",
      couponCode: "SAVE20",
      ctaType: "ORDER",
      ctaUrl: SAMPLE_URL,
      eventStartDate: "2026-11-01T00:00:00Z",
      eventEndDate: "2026-11-05T00:00:00Z",
    });

    assert.equal(offerPayload.topicType, "OFFER");
    assert.deepEqual(offerPayload.callToAction, { actionType: "ORDER", url: SAMPLE_URL });
    assert.deepEqual(offerPayload.offer, { couponCode: "SAVE20", redeemOnlineUrl: SAMPLE_URL });
    assert.deepEqual(offerPayload.event, {
      title: "Diwali 20% Off",
      schedule: {
        startDate: { year: 2026, month: 11, day: 1 },
        endDate: { year: 2026, month: 11, day: 5 },
      },
    });

    const callPayload = buildGbpLocalPostPayload({
      summary: "Book your car wash slot today.",
      topicType: "STANDARD",
      ctaType: "CALL",
    });
    assert.deepEqual(callPayload.callToAction, { actionType: "CALL" });
  });

  it("computes exponential backoff retries and marks FAILED once maxRetries is reached", () => {
    const base = new Date("2026-12-13T10:00:00Z");
    const first = computeRetrySchedule(0, 3, base);
    assert.equal(first.shouldRetry, true);
    assert.equal(first.nextStatus, "SCHEDULED");
    assert.equal(first.nextRetryCount, 1);
    assert.equal(first.nextRetryAt?.toISOString(), "2026-12-13T10:15:00.000Z");

    const second = computeRetrySchedule(1, 3, base);
    assert.equal(second.shouldRetry, true);
    assert.equal(second.nextRetryAt?.toISOString(), "2026-12-13T11:00:00.000Z");

    const final = computeRetrySchedule(2, 3, base);
    assert.equal(final.shouldRetry, false);
    assert.equal(final.nextStatus, "FAILED");
    assert.equal(final.nextRetryAt, null);
  });
});
