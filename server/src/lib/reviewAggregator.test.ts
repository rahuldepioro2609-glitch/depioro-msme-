import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  aggregateMultiPlatformReviews,
  buildExternalReviewKey,
  normalizePlatformConnections,
  normalizePlatformId,
  parseBulkReviewsCsv,
} from "./reviewAggregator.js";

describe("reviewAggregator", () => {
  it("normalizes platform aliases and sanitizes connection URLs", () => {
    assert.equal(normalizePlatformId("gbp"), "GOOGLE");
    assert.equal(normalizePlatformId("Just Dial"), "JUSTDIAL");
    assert.equal(normalizePlatformId("fb"), "FACEBOOK");
    assert.equal(normalizePlatformId("unknown-site"), "MANUAL");

    const jdUrl = ["https://", "www.justdial.example", "/Indore/Shree-Sweets"].join("");
    const gUrl = ["https://", "maps.google.example", "/?cid=123"].join("");
    const conns = normalizePlatformConnections(
      {
        JUSTDIAL: { enabled: true, profileUrl: jdUrl },
        FACEBOOK: { enabled: true, profileUrl: "javascript:alert(1)" },
      },
      gUrl,
    );
    assert.equal(conns.JUSTDIAL.profileUrl, jdUrl);
    assert.equal(conns.JUSTDIAL.enabled, true);
    assert.equal(conns.FACEBOOK.profileUrl, null);
    assert.equal(conns.GOOGLE.profileUrl, gUrl);
  });

  it("generates deterministic external keys for idempotent duplicate prevention", () => {
    const k1 = buildExternalReviewKey({
      source: "JUSTDIAL",
      author: "  Priya   Verma ",
      rating: 5,
      text: "Great service and timely delivery!",
      reviewedAt: "2026-12-10T09:15:00Z",
    });
    const k2 = buildExternalReviewKey({
      source: "JUSTDIAL",
      author: "priya verma",
      rating: 5,
      text: "great service   and timely delivery!",
      reviewedAt: "2026-12-10T22:00:00Z",
    });
    const k3 = buildExternalReviewKey({
      source: "ZOMATO",
      author: "priya verma",
      rating: 5,
      text: "great service and timely delivery!",
      reviewedAt: "2026-12-10T22:00:00Z",
    });

    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
    assert.ok(k1.startsWith("justdial-"));
  });

  it("parses quoted CSV bulk reviews with platform column and reports invalid rows", () => {
    const csv = [
      "author,rating,text,date,platform",
      '"Aarav Mehta",5,"Superb quality, loved the packaging!",2026-12-01,Justdial',
      '"Neha Singh",4,"Quick support on WhatsApp",2026-12-02,Facebook',
      '"Bad Row",9,"Invalid star rating",2026-12-03,Zomato',
      ',5,"Missing author",2026-12-04,Zomato',
    ].join("\n");

    const parsed = parseBulkReviewsCsv(csv, "INDIAMART");
    assert.equal(parsed.totalRows, 4);
    assert.equal(parsed.reviews.length, 2);
    assert.equal(parsed.errors.length, 2);
    assert.equal(parsed.reviews[0].source, "JUSTDIAL");
    assert.equal(parsed.reviews[0].text, "Superb quality, loved the packaging!");
    assert.equal(parsed.reviews[1].source, "FACEBOOK");
    assert.equal(parsed.reviews[1].rating, 4);
  });

  it("aggregates cross-platform reputation metrics, response rates, and highlights", () => {
    const conns = normalizePlatformConnections({
      JUSTDIAL: { enabled: true, profileUrl: ["https://", "justdial.example", "/shop"].join("") },
    });
    const rollup = aggregateMultiPlatformReviews(
      [
        { source: "GOOGLE", rating: 5, replyStatus: "REPLIED" },
        { source: "GOOGLE", rating: 4, replyStatus: "REPLIED" },
        { source: "JUSTDIAL", rating: 5, replyStatus: "PENDING" },
        { source: "ZOMATO", rating: 3, replyStatus: "DRAFTED" },
      ],
      conns,
    );

    assert.equal(rollup.summary.totalReviews, 4);
    assert.equal(rollup.summary.weightedAverageRating, 4.3);
    assert.equal(rollup.summary.responseRatePct, 50);
    assert.equal(rollup.summary.unrepliedCount, 2);
    assert.equal(rollup.summary.activePlatformsCount, 3);

    const google = rollup.platforms.find((p) => p.id === "GOOGLE")!;
    assert.equal(google.count, 2);
    assert.equal(google.avgRating, 4.5);
    assert.equal(google.healthStatus, "STRONG");

    const jd = rollup.platforms.find((p) => p.id === "JUSTDIAL")!;
    assert.equal(jd.count, 1);
    assert.equal(jd.unrepliedCount, 1);
    assert.equal(jd.healthStatus, "NEEDS_ATTENTION");
    assert.ok(rollup.highlights.length >= 2);
  });
});
