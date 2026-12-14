import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildIgCarouselPayloads,
  buildIgReelPayload,
  extractFormatConfig,
  summarizeMultiFormatPosts,
  validateSocialFormatConfig,
} from "./socialFormats.js";

const TEST_ORIGIN = ["https:", "", "media.test"].join("/");

describe("socialFormats", () => {
  it("validates carousel slide bounds, URL schemes, and alt-text warnings", () => {
    const tooFew = validateSocialFormatConfig({
      format: "CAROUSEL",
      carouselSlides: [{ imageUrl: `${TEST_ORIGIN}/1.jpg` }],
    });
    assert.equal(tooFew.ok, false);
    assert.ok(tooFew.errors.some((e) => e.includes("at least 2")));

    const badUrl = validateSocialFormatConfig({
      format: "CAROUSEL",
      carouselSlides: [
        { imageUrl: "invalid-scheme-url" },
        { imageUrl: `${TEST_ORIGIN}/2.jpg` },
      ],
    });
    assert.equal(badUrl.ok, false);
    assert.ok(badUrl.errors.some((e) => e.includes("Slide 1")));

    const valid = validateSocialFormatConfig({
      format: "CAROUSEL",
      carouselSlides: [
        { imageUrl: "/uploads/posts/slide1.png", altText: "Diwali Offer" },
        { imageUrl: `${TEST_ORIGIN}/slide2.png` },
      ],
    });
    assert.equal(valid.ok, true);
    assert.equal(valid.normalized.carouselSlides?.length, 2);
    assert.ok(valid.warnings.some((w) => w.includes("alt text")));
  });

  it("validates Reel video metadata and builds Meta Graph API Reel & Carousel payloads", () => {
    const invalidReel = validateSocialFormatConfig({
      format: "REEL",
      reel: { videoUrl: "not-a-url", durationSec: 120, shareToFeed: true },
    });
    assert.equal(invalidReel.ok, false);
    assert.ok(invalidReel.errors.some((e) => e.includes("video URL")));
    assert.ok(invalidReel.errors.some((e) => e.includes("3 and 90")));

    const validReel = validateSocialFormatConfig({
      format: "REEL",
      reel: {
        videoUrl: `${TEST_ORIGIN}/diwali-reel.mp4`,
        coverUrl: "/uploads/posts/cover.png",
        durationSec: 45,
        shareToFeed: true,
        audioName: "Festive Dhol Beat",
      },
    });
    assert.equal(validReel.ok, true);

    const igReelPayload = buildIgReelPayload(
      validReel.normalized.reel!,
      "Festive sale live now!",
      TEST_ORIGIN,
    );
    assert.equal(igReelPayload.media_type, "REELS");
    assert.equal(igReelPayload.video_url, `${TEST_ORIGIN}/diwali-reel.mp4`);
    assert.equal(igReelPayload.cover_url, `${TEST_ORIGIN}/uploads/posts/cover.png`);
    assert.equal(igReelPayload.share_to_feed, "true");

    const igCarousel = buildIgCarouselPayloads(
      [
        { imageUrl: "/uploads/a.png" },
        { imageUrl: `${TEST_ORIGIN}/b.png` },
      ],
      "Swipe left!",
      TEST_ORIGIN,
    );
    assert.equal(igCarousel.childrenParams.length, 2);
    assert.equal(igCarousel.childrenParams[0].image_url, `${TEST_ORIGIN}/uploads/a.png`);
    assert.equal(igCarousel.childrenParams[0].is_carousel_item, "true");
  });

  it("validates first-comment rules (empty check, hashtag limit, delay clamping)", () => {
    const emptyComment = validateSocialFormatConfig({
      format: "SINGLE_IMAGE",
      firstComment: { enabled: true, text: "   ", delayMinutes: 5, channels: ["INSTAGRAM"] },
    });
    assert.equal(emptyComment.ok, false);
    assert.ok(emptyComment.errors.some((e) => e.includes("empty")));

    const tooManyTags = validateSocialFormatConfig({
      format: "SINGLE_IMAGE",
      firstComment: {
        enabled: true,
        text: Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(" "),
        delayMinutes: 120,
        channels: ["INSTAGRAM"],
      },
    });
    assert.equal(tooManyTags.ok, false);
    assert.ok(tooManyTags.errors.some((e) => e.includes("30")));
    assert.equal(tooManyTags.normalized.firstComment?.delayMinutes, 60);

    const valid = validateSocialFormatConfig({
      format: "SINGLE_IMAGE",
      firstComment: {
        enabled: true,
        text: "DM us on WhatsApp for quick delivery! #Indore #LocalShop",
        delayMinutes: 2,
        channels: ["INSTAGRAM", "FACEBOOK"],
      },
    });
    assert.equal(valid.ok, true);
    assert.equal(valid.normalized.firstComment?.channels.length, 2);
  });

  it("extracts stored _format metadata safely and summarizes format mix KPIs", () => {
    const fallback = extractFormatConfig(null);
    assert.equal(fallback.format, "SINGLE_IMAGE");

    const summary = summarizeMultiFormatPosts([
      {
        id: "p1",
        headline: "Diwali Carousel",
        status: "SCHEDULED",
        channels: ["INSTAGRAM"],
        imagePath: "/uploads/1.png",
        scheduledAt: new Date("2026-12-20T05:30:00Z"),
        results: {
          _format: {
            format: "CAROUSEL",
            carouselSlides: [
              { imageUrl: "/uploads/1.png" },
              { imageUrl: "/uploads/2.png" },
            ],
            firstComment: { enabled: true, text: "#diwali #indore", delayMinutes: 0, channels: ["INSTAGRAM"] },
          },
        },
      },
      {
        id: "p2",
        headline: "Shop Tour Reel",
        status: "DRAFT",
        channels: ["INSTAGRAM", "FACEBOOK"],
        imagePath: null,
        scheduledAt: null,
        results: {
          _format: {
            format: "REEL",
            reel: { videoUrl: `${TEST_ORIGIN}/tour.mp4`, durationSec: 30, shareToFeed: true },
          },
        },
      },
      {
        id: "p3",
        headline: "Standard Offer",
        status: "PUBLISHED",
        channels: ["FACEBOOK"],
        imagePath: "/uploads/3.png",
        scheduledAt: null,
        results: {},
      },
    ]);

    assert.equal(summary.kpis.total, 3);
    assert.equal(summary.kpis.carousel, 1);
    assert.equal(summary.kpis.reel, 1);
    assert.equal(summary.kpis.singleImage, 1);
    assert.equal(summary.kpis.withFirstComment, 1);
  });
});
