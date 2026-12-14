import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildReviewWidgetPayload,
  generateWidgetEmbedSnippets,
  normalizeReviewWidgetConfig,
  renderReviewWidgetHtml,
  renderTrustBadgeSvg,
} from "./reviewWidget.js";

const SAMPLE_REVIEWS = [
  {
    id: "r1",
    author: "Ananya Sharma",
    rating: 5,
    text: "Best quality sweets and super fast delivery!",
    reply: "Thank you Ananya ji!",
    replyStatus: "REPLIED",
    reviewedAt: "2026-12-10T10:00:00Z",
    createdAt: "2026-12-10T10:00:00Z",
  },
  {
    id: "r2",
    author: "Vikram Patel",
    rating: 3,
    text: "Good taste but slight delay on weekend.",
    reply: null,
    replyStatus: "PENDING",
    reviewedAt: "2026-12-11T10:00:00Z",
    createdAt: "2026-12-11T10:00:00Z",
  },
  {
    id: "r3",
    author: "Meera Joshi",
    rating: 5,
    text: "Always fresh <script>alert(1)</script> & hygienic.",
    reply: "Glad you loved it!",
    replyStatus: "REPLIED",
    reviewedAt: "2026-12-12T10:00:00Z",
    createdAt: "2026-12-12T10:00:00Z",
  },
  {
    id: "r4",
    author: "Rohan Verma",
    rating: 4,
    text: "Great packaging and polite staff.",
    reply: null,
    replyStatus: "DRAFTED",
    reviewedAt: "2026-12-13T10:00:00Z",
    createdAt: "2026-12-13T10:00:00Z",
  },
];

describe("reviewWidget", () => {
  it("normalizes widget config with strict bounds and hex validation", () => {
    const cfg = normalizeReviewWidgetConfig(
      {
        layout: "INVALID",
        theme: "DARK",
        accentColor: "not-a-hex",
        minRating: 9,
        maxReviews: 99,
        pinnedReviewIds: ["r1", "r1", "r2", "r3", "r4", "r5", "r6", "r7"],
      },
      "#059669",
    );
    assert.equal(cfg.layout, "GRID");
    assert.equal(cfg.theme, "DARK");
    assert.equal(cfg.accentColor, "#059669");
    assert.equal(cfg.minRating, 5);
    assert.equal(cfg.maxReviews, 12);
    assert.equal(cfg.pinnedReviewIds.length, 6);
  });

  it("curates reviews by minRating, pinned priority, and privacy/reply toggles", () => {
    const cfg = normalizeReviewWidgetConfig({
      minRating: 4,
      maxReviews: 3,
      showReviewerName: false,
      showReply: true,
      pinnedReviewIds: ["r4"],
    });
    const payload = buildReviewWidgetPayload({
      business: { name: "Shree Sweets", city: "Indore", category: "Bakery", slug: "shree-sweets" },
      reviews: SAMPLE_REVIEWS,
      config: cfg,
      ctaUrl: "javascript:alert(1)",
    });

    assert.equal(payload.summary.totalReviews, 4);
    assert.equal(payload.summary.averageRating, 4.3);
    assert.equal(payload.summary.fiveStarCount, 2);
    assert.equal(payload.ctaUrl, null);
    assert.equal(payload.reviews.length, 3);
    // Pinned review r4 comes first despite 4-star rating
    assert.equal(payload.reviews[0].id, "r4");
    assert.equal(payload.reviews[0].pinned, true);
    assert.equal(payload.reviews[0].author, "Verified Customer");
    // Only REPLIED reviews expose owner reply
    assert.equal(payload.reviews[0].reply, null);
    assert.equal(payload.reviews[1].id, "r3");
    assert.equal(payload.reviews[1].reply, "Glad you loved it!");
  });

  it("renders XSS-safe embed HTML and valid SVG trust badge", () => {
    const cfg = normalizeReviewWidgetConfig({ layout: "GRID", theme: "LIGHT", minRating: 4 });
    const safeUrl = ["https://", "g.page", "/r/shree-sweets/review"].join("");
    const payload = buildReviewWidgetPayload({
      business: { name: "Shree <Sweets> & Co", city: "Indore", category: "Bakery", slug: "shree-sweets" },
      reviews: SAMPLE_REVIEWS,
      config: cfg,
      ctaUrl: safeUrl,
    });

    const html = renderReviewWidgetHtml(payload);
    assert.ok(html.includes("Shree &lt;Sweets&gt; &amp; Co"));
    assert.ok(!html.includes("<script>alert(1)</script>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(html.includes(safeUrl));

    const svg = renderTrustBadgeSvg(payload);
    assert.ok(svg.startsWith("<?xml"));
    assert.ok(svg.includes("4.3"));
    assert.ok(svg.includes("4 Google reviews"));
    assert.ok(svg.includes("Shree &lt;Sweets&gt; &amp; Co"));
  });

  it("generates iframe, script loader, and SVG badge embed snippets", () => {
    const apiOrigin = ["https://", "api.depioro.example"].join("");
    const storeUrl = ["https://", "app.depioro.example", "/s/shree-sweets"].join("");
    const snippets = generateWidgetEmbedSnippets({
      apiOrigin,
      slug: "shree-sweets",
      businessName: "Shree Sweets",
      layout: "BADGE",
      reviewCount: 4,
      storeUrl,
    });

    assert.equal(snippets.recommendedHeight, 116);
    assert.ok(snippets.iframeHtml.includes("/api/public/review-widget/shree-sweets/embed"));
    assert.ok(snippets.scriptHtml.includes("depioro-reviews-shree-sweets"));
    assert.ok(snippets.badgeImgHtml.includes("/api/public/review-widget/shree-sweets/badge.svg"));
    assert.ok(snippets.badgeImgHtml.includes(storeUrl));
  });
});
