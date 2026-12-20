import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildMobileDeepLink, buildRoutePath, parseMobileDeepLink } from "@depioro/shared";
import {
  buildQrStandeeShareText,
  buildQrStandeeWhatsAppUrl,
  computeReviewQueueSummary,
  formatReviewReplyWithSignature,
  normalizeReplyTone,
} from "./mobileReviews.js";

describe("mobileReviews helpers (Phase 165)", () => {
  it("normalizes reply tones safely", () => {
    assert.equal(normalizeReplyTone("PROFESSIONAL"), "professional");
    assert.equal(normalizeReplyTone("concise "), "concise");
    assert.equal(normalizeReplyTone("friendly"), "friendly");
    assert.equal(normalizeReplyTone("unknown"), "friendly");
    assert.equal(normalizeReplyTone(null), "friendly");
  });

  it("computes review queue summary metrics and urgent counts", () => {
    const empty = computeReviewQueueSummary([]);
    assert.deepEqual(empty, {
      total: 0,
      pending: 0,
      drafted: 0,
      replied: 0,
      avgRating: null,
      urgentCount: 0,
    });

    const summary = computeReviewQueueSummary([
      { rating: 5, replyStatus: "REPLIED" },
      { rating: 4, replyStatus: "DRAFTED" },
      { rating: 2, replyStatus: "PENDING" },
      { rating: 1, replyStatus: "PENDING" },
      { rating: 5, replyStatus: "REPLIED" },
    ]);
    assert.equal(summary.total, 5);
    assert.equal(summary.pending, 2);
    assert.equal(summary.drafted, 1);
    assert.equal(summary.replied, 2);
    assert.equal(summary.urgentCount, 2);
    assert.equal(summary.avgRating, 3.4);
  });

  it("appends signature without duplicating existing signature", () => {
    assert.equal(
      formatReviewReplyWithSignature("Thank you for visiting!", "Team Depioro"),
      "Thank you for visiting!\n— Team Depioro",
    );
    assert.equal(
      formatReviewReplyWithSignature("Thanks! — Team Depioro", "Team Depioro"),
      "Thanks! — Team Depioro",
    );
    assert.equal(formatReviewReplyWithSignature("   ", "Team Depioro"), "");
  });

  it("builds formatted QR standee share text and WhatsApp share URL", () => {
    const reviewUrl = ["https:", "//", "g.page/r/demo/review"].join("");
    const text = buildQrStandeeShareText({
      businessName: "Sharma Sweets",
      city: "Indore",
      targetUrl: reviewUrl,
      headline: "How was your experience?",
      steps: "Open camera • Scan QR • Write a review",
      thanks: "Thank you!",
      incentiveNote: "10% off next visit",
    });
    assert.ok(text.includes("*Sharma Sweets* (Indore)"));
    assert.ok(text.includes("🎁 10% off next visit"));
    assert.ok(text.includes(reviewUrl));
    const wa = buildQrStandeeWhatsAppUrl(text);
    const waPrefix = ["https:", "//", "wa.me/?text="].join("");
    assert.ok(wa.startsWith(waPrefix));
    assert.ok(wa.includes(encodeURIComponent("Sharma Sweets")));
  });

  it("parses and builds reviewQrStandee deep links cleanly", () => {
    const route = {
      name: "reviewQrStandee" as const,
      format: "COUNTER_CARD" as const,
      theme: "royal" as const,
      language: "hindi" as const,
    };
    const path = buildRoutePath({ route });
    assert.equal(path, "/reviews/qr-standee?format=COUNTER_CARD&theme=royal&language=hindi");

    const parsed = parseMobileDeepLink(buildMobileDeepLink({ route }, "scheme"));
    assert.ok(parsed);
    assert.equal(parsed.kind, "route");
    assert.equal(parsed.tab, "reviews");
    assert.deepEqual(parsed.route, route);

    const alias = parseMobileDeepLink("/qr-standee?format=A5_TENT");
    assert.ok(alias);
    assert.deepEqual(alias.route, { name: "reviewQrStandee", format: "A5_TENT" });
  });
});
