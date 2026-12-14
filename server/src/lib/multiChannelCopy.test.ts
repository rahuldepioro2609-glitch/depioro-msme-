import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveStarterBrandDna } from "./contentBrandDna.js";
import {
  buildFallbackMultiChannelPack,
  buildMultiChannelPrompt,
  COPY_CHANNELS,
  evaluateChannelCopy,
  formatCopyPackMarkdown,
  normalizeAndEvaluateCopyPack,
} from "./multiChannelCopy.js";

const sampleBusiness = {
  name: "Shree Ganesh Sweets",
  city: "Indore",
  category: "Sweet Shop",
  phone: "9876543210",
  storeUrl: ["https:", "", "depioro.ai", "s", "shree-ganesh"].join("/"),
};

const sampleDna = deriveStarterBrandDna({
  name: sampleBusiness.name,
  city: sampleBusiness.city,
  category: sampleBusiness.category,
  phone: sampleBusiness.phone,
});

describe("multiChannelCopy", () => {
  it("generates tailored fallback variants across all 5 channels respecting channel rules", () => {
    const raw = buildFallbackMultiChannelPack(
      sampleBusiness,
      {
        channels: [...COPY_CHANNELS],
        goal: "FESTIVAL",
        occasion: "Diwali",
        topic: "Fresh kaju katli and dry-fruit gift hampers ready for pre-booking.",
        language: "hinglish",
        products: [{ name: "Kaju Katli 1kg", price: 95000, mrp: 110000 }],
      },
      sampleDna,
    );
    const evaluated = normalizeAndEvaluateCopyPack(raw, sampleDna);
    assert.equal(evaluated.length, 5);

    const gbp = evaluated.find((v) => v.channel === "GBP_UPDATE")!;
    assert.equal(gbp.hashtags.length, 0);
    assert.ok(gbp.evaluation.passed);

    const ig = evaluated.find((v) => v.channel === "INSTAGRAM_FACEBOOK")!;
    assert.ok(ig.hashtags.length >= 2);
    assert.ok(ig.evaluation.passed);

    const wa = evaluated.find((v) => v.channel === "WHATSAPP_BROADCAST")!;
    assert.ok(wa.body.includes("{name}"));
    assert.equal(wa.hashtags.length, 0);

    const ad = evaluated.find((v) => v.channel === "META_GOOGLE_AD")!;
    assert.ok(ad.headline.length <= 40);

    const blog = evaluated.find((v) => v.channel === "LOCAL_MICRO_BLOG")!;
    assert.ok(blog.body.includes("## "));
    assert.ok(blog.metaDescription && blog.metaDescription.length > 10);
  });

  it("flags hashtags on GBP, banned words, and oversized ad headlines during channel evaluation", () => {
    const gbpBad = evaluateChannelCopy(
      {
        channel: "GBP_UPDATE",
        headline: "Offer",
        body: "We are guaranteed #1 cheapest shop #diwali #indore",
        cta: "",
        hashtags: ["#diwali"],
      },
      sampleDna,
    );
    assert.equal(gbpBad.passed, false);
    assert.ok(gbpBad.brandAudit.bannedViolations.includes("cheapest"));
    assert.ok(gbpBad.warnings.some((w) => w.includes("without hashtags")));

    const adBad = evaluateChannelCopy(
      {
        channel: "META_GOOGLE_AD",
        headline: "This Local Ad Headline Is Definitely Way Too Long For Meta And Google Ads",
        body: "Visit our sweet shop in Indore today for fresh festive sweets and gift boxes.",
        cta: "Order Now",
        hashtags: [],
      },
      sampleDna,
    );
    assert.ok(adBad.warnings.some((w) => w.includes("<= 40 chars")));
  });

  it("compiles structured multi-channel AI prompt with business context, products, and channel specs", () => {
    const prompt = buildMultiChannelPrompt(
      sampleBusiness,
      {
        channels: ["GBP_UPDATE", "WHATSAPP_BROADCAST"],
        goal: "OFFER",
        occasion: "Weekend",
        topic: "10% off family packs",
        language: "english",
        products: [{ name: "Family Namkeen Pack", price: 35000, mrp: 40000 }],
      },
      "BRAND DNA FOR SHREE GANESH SWEETS",
    );
    assert.ok(prompt.includes("BRAND DNA FOR SHREE GANESH SWEETS"));
    assert.ok(prompt.includes("GBP_UPDATE"));
    assert.ok(prompt.includes("WHATSAPP_BROADCAST"));
    assert.ok(prompt.includes("Family Namkeen Pack: ₹350 (MRP ₹400)"));
  });

  it("exports a clean Markdown copy pack with scores, headlines, CTAs, and hashtags", () => {
    const raw = buildFallbackMultiChannelPack(
      sampleBusiness,
      {
        channels: ["INSTAGRAM_FACEBOOK", "LOCAL_MICRO_BLOG"],
        goal: "LOCAL_SEO",
        topic: "Pure desi ghee mithai delivered across Indore",
        language: "english",
      },
      sampleDna,
    );
    const evaluated = normalizeAndEvaluateCopyPack(raw, sampleDna);
    const md = formatCopyPackMarkdown(sampleBusiness.name, "Pure desi ghee mithai", evaluated);
    assert.ok(md.includes("# Multi-Channel Copy Pack — Shree Ganesh Sweets"));
    assert.ok(md.includes("## Instagram & Facebook Caption"));
    assert.ok(md.includes("## Local SEO Micro-Blog"));
    assert.ok(md.includes("**CTA:**"));
  });
});
