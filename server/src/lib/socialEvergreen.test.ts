import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildLinkInBioPayload,
  buildRecycledCaption,
  DEFAULT_EVERGREEN_POLICY,
  normalizeEvergreenPolicy,
  selectEvergreenCandidates,
} from "./socialEvergreen.js";

const TEST_SITE = ["https:", "", "shop.test"].join("/");

describe("socialEvergreen", () => {
  it("normalizes evergreen policy bounds and filters invalid custom bio URLs", () => {
    const policy = normalizeEvergreenPolicy({
      cooldownDays: 2,
      maxRecyclesPerPost: 99,
      preferredHourIst: 25,
      bioLinks: [
        { label: "Menu", url: `${TEST_SITE}/menu` },
        { label: "Bad", url: "not-a-valid-url" },
      ],
    });
    assert.equal(policy.cooldownDays, 7);
    assert.equal(policy.maxRecyclesPerPost, 10);
    assert.equal(policy.preferredHourIst, 21);
    assert.equal(policy.bioLinks.length, 1);
    assert.equal(policy.bioLinks[0].label, "Menu");
  });

  it("selects eligible evergreen candidates while excluding festivals, cooldown posts, and maxed posts", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    const result = selectEvergreenCandidates({
      now,
      policy: { ...DEFAULT_EVERGREEN_POLICY, cooldownDays: 30, maxRecyclesPerPost: 2 },
      posts: [
        {
          id: "eligible-1",
          kind: "PRODUCT",
          headline: "Handmade Besan Ladoo",
          caption: "Fresh pure ghee ladoos available daily!",
          hashtags: ["#indore"],
          imagePath: "/uploads/ladoo.png",
          channels: ["INSTAGRAM"],
          status: "PUBLISHED",
          publishedAt: new Date("2026-10-15T06:00:00Z"),
          createdAt: new Date("2026-10-15T05:00:00Z"),
          results: {
            _metrics: {
              INSTAGRAM: { reach: 1200, impressions: 1500, likes: 90, comments: 12, shares: 8, saves: 10 },
            },
          },
        },
        {
          id: "festival-skip",
          kind: "FESTIVAL",
          headline: "Happy Diwali",
          caption: "Diwali greetings!",
          hashtags: [],
          imagePath: "/uploads/diwali.png",
          channels: ["INSTAGRAM"],
          status: "PUBLISHED",
          publishedAt: new Date("2026-10-20T06:00:00Z"),
          createdAt: new Date("2026-10-20T05:00:00Z"),
          results: {},
        },
        {
          id: "cooldown-blocked",
          kind: "PRODUCT",
          headline: "Winter Special",
          caption: "Hot jalebi",
          hashtags: [],
          imagePath: "/uploads/jalebi.png",
          channels: ["FACEBOOK"],
          status: "PUBLISHED",
          publishedAt: new Date("2026-12-05T06:00:00Z"),
          createdAt: new Date("2026-12-05T05:00:00Z"),
          results: {},
        },
        {
          id: "maxed-out",
          kind: "TIP",
          headline: "Storage Tip",
          caption: "Keep sweets cool",
          hashtags: [],
          imagePath: null,
          channels: ["FACEBOOK"],
          status: "PUBLISHED",
          publishedAt: new Date("2026-09-01T06:00:00Z"),
          createdAt: new Date("2026-09-01T05:00:00Z"),
          results: { _evergreen: { recycleCount: 2 } },
        },
      ],
    });

    assert.equal(result.kpis.eligibleCount, 1);
    assert.equal(result.kpis.cooldownBlocked, 1);
    assert.equal(result.kpis.maxedOut, 1);
    assert.equal(result.candidates[0].id, "eligible-1");
    assert.ok(result.candidates[0].evergreenScore >= 70);
  });

  it("rotates fresh evergreen hook prefixes without stacking duplicate prefixes", () => {
    const first = buildRecycledCaption("Pure ghee sweets made fresh daily!", 0);
    assert.ok(first.startsWith("Customer favourite highlight:"));
    const second = buildRecycledCaption(first, 1);
    assert.ok(second.startsWith("Still one of our top picks:"));
    assert.ok(!second.includes("Customer favourite highlight:"));
  });

  it("builds a complete Link-in-Bio storefront payload with store, WhatsApp, and custom links", () => {
    const payload = buildLinkInBioPayload({
      business: {
        storeSlug: "shree-sweets",
        name: "Shree Sweets",
        category: "Sweet Shop",
        city: "Indore",
        phone: "9876543210",
        brandColor: "#7657F6",
        logoUrl: null,
        googleMapsUrl: `${TEST_SITE}/maps`,
        googleReviewUrl: `${TEST_SITE}/review`,
      },
      policy: {
        ...DEFAULT_EVERGREEN_POLICY,
        bioLinks: [{ label: "Festive Brochure", url: `${TEST_SITE}/brochure` }],
      },
      webUrl: TEST_SITE,
      products: [{ id: "pr1", name: "Kaju Katli", price: 90000, imageUrl: null }],
      recentPosts: [
        { id: "p1", headline: "Fresh Kaju Katli", imagePath: "/uploads/kaju.png", publishedAt: new Date("2026-12-10T00:00:00Z") },
      ],
    });

    assert.equal(payload.slug, "shree-sweets");
    assert.ok(payload.links.some((l) => l.kind === "STORE" && l.url.endsWith("/s/shree-sweets")));
    assert.ok(payload.links.some((l) => l.kind === "WHATSAPP" && l.url.includes("919876543210")));
    assert.ok(payload.links.some((l) => l.kind === "CUSTOM" && l.label === "Festive Brochure"));
    assert.equal(payload.featuredProducts.length, 1);
    assert.equal(payload.recentPosts.length, 1);
  });
});
