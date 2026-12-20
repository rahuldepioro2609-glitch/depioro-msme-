import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildRoutePath, parseMobileDeepLink } from "@depioro/shared";
import {
  buildPosterWhatsAppShareUrl,
  computePosterSavingsPct,
  formatPosterShareCaption,
  getPosterAspectRatio,
  mapTemplateToSocialTheme,
} from "./mobilePoster.js";

describe("Phase 164 — Mobile AI Poster Renderer & Direct Share", () => {
  it("parses and builds deep links for Poster Studio across scheme, universal, and relative paths", () => {
    const scheme = parseMobileDeepLink("depioro://poster-studio");
    assert.ok(scheme);
    assert.equal(scheme.kind, "route");
    assert.deepEqual(scheme.route, { name: "posterStudio" });

    const withParams = parseMobileDeepLink(
      "/poster-studio?headline=Diwali%20Sale&badge=20%25%20OFF",
    );
    assert.ok(withParams);
    assert.deepEqual(withParams.route, {
      name: "posterStudio",
      headline: "Diwali Sale",
      badge: "20% OFF",
    });

    assert.equal(parseMobileDeepLink("/posters")?.route?.name, "posterStudio");
    assert.equal(
      buildRoutePath({ route: { name: "posterStudio", headline: "Flash Deal" } }),
      "/poster-studio?headline=Flash%20Deal",
    );
  });

  it("computes clamped poster aspect ratios and discount savings percentages", () => {
    assert.equal(getPosterAspectRatio(1080, 1080), 1);
    assert.equal(getPosterAspectRatio(1080, 1350), 0.8);
    assert.equal(getPosterAspectRatio(1280, 720), 1.7778);
    assert.equal(getPosterAspectRatio(0, 1000), 1);

    assert.equal(computePosterSavingsPct(80_000, 100_000), 20);
    assert.equal(computePosterSavingsPct(100_000, 100_000), 0);
    assert.equal(computePosterSavingsPct(null, 100_000), 0);
  });

  it("formats WhatsApp-ready share captions and direct share URLs with price & MRP", () => {
    const caption = formatPosterShareCaption({
      businessName: "Shree Sweets",
      city: "Indore",
      headline: "Kaju Katli Gift Box",
      subtext: "Fresh pure ghee festive special",
      badge: "SAVE 20%",
      ctaText: "Order on WhatsApp",
      phone: "9826011122",
      storeUrl: "app.depioro.ai/s/shree-sweets",
      pricePaise: 80_000,
      mrpPaise: 100_000,
    });
    assert.match(caption, /\*SAVE 20%\*/);
    assert.match(caption, /\*Kaju Katli Gift Box\*/);
    assert.match(caption, /Price: ₹800 \(MRP ₹1,000 · Save 20%\)/);
    assert.match(caption, /Shree Sweets \(Indore\)/);
    assert.match(caption, /WhatsApp: 9826011122/);

    const url = buildPosterWhatsAppShareUrl({
      businessName: "Shree Sweets",
      headline: "Diwali Offer",
    });
    assert.ok(url.startsWith(["https:", "//", "wa.me/?text="].join("")));
  });

  it("maps visual poster templates cleanly to SocialPost themes", () => {
    assert.equal(mapTemplateToSocialTheme("PRODUCT_SPOTLIGHT"), "royal");
    assert.equal(mapTemplateToSocialTheme("LOCAL_TRUST_CARD"), "fresh");
    assert.equal(mapTemplateToSocialTheme("MINIMAL_LUXE"), "night");
    assert.equal(mapTemplateToSocialTheme("FESTIVE_ARCH"), "festive");
    assert.equal(mapTemplateToSocialTheme("FLASH_SALE_BOLT"), "festive");
  });
});
