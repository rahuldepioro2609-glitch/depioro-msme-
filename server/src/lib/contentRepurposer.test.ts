import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveStarterBrandDna } from "./contentBrandDna.js";
import {
  buildFallbackRepurposedPack,
  formatRepurposedPackMarkdown,
  normalizeAndEvaluateRepurposedPack,
} from "./contentRepurposer.js";

const sampleBusiness = {
  name: "Sharma Sweets",
  city: "Indore",
  category: "Sweet Shop",
  phone: "+919876543210",
  storeUrl: ["https:", "", "depioro.ai", "s", "sharma-sweets"].join("/"),
};

const sampleDna = deriveStarterBrandDna({
  name: sampleBusiness.name,
  city: sampleBusiness.city,
  category: sampleBusiness.category,
  phone: sampleBusiness.phone,
  aiLanguage: "hinglish",
});

describe("contentRepurposer", () => {
  it("multiplies a 5-star customer review across 4 targets with tone shift", () => {
    const sourceText = "Best Kaju Katli in Indore! Bought the ₹950 festive box and everyone loved the freshness.";
    const drafts = buildFallbackRepurposedPack(
      sampleBusiness,
      {
        sourceType: "CUSTOMER_REVIEW",
        sourceTitle: "5★ Review by Priya",
        sourceText,
        targets: ["GBP_UPDATE", "INSTAGRAM_CAROUSEL_CAPTION", "WHATSAPP_BROADCAST", "REEL_HOOK_SCRIPT"],
        tone: "TRUST_STORY",
        targetLanguage: "hinglish",
      },
      sampleDna,
    );
    const evaluated = normalizeAndEvaluateRepurposedPack(drafts, sourceText, sampleDna);
    assert.equal(evaluated.length, 4);
    assert.ok(evaluated.every((e) => e.score >= 80 && e.preservedNumbers));
    assert.equal(evaluated.find((e) => e.target === "GBP_UPDATE")?.hashtags.length, 0);
    assert.equal(evaluated.find((e) => e.target === "WHATSAPP_BROADCAST")?.hashtags.length, 0);
    assert.ok((evaluated.find((e) => e.target === "INSTAGRAM_CAROUSEL_CAPTION")?.hashtags.length ?? 0) >= 3);
  });

  it("strips hashtags on GBP/WhatsApp/Meta Ad targets even if passed in raw drafts", () => {
    const evaluated = normalizeAndEvaluateRepurposedPack(
      [
        {
          target: "GBP_UPDATE",
          headline: "Weekend Sale",
          body: "Visit Sharma Sweets in Indore this weekend for fresh sweets and quick WhatsApp ordering.",
          cta: "Order on WhatsApp",
          hashtags: ["#Indore", "#Sweets"],
        },
        {
          target: "META_LOCAL_AD",
          headline: "Very Long Headline That Exceeds The Strict Forty Character Limit Easily",
          body: "Fresh sweets in Indore. WhatsApp us now.",
          cta: "Order Now",
          hashtags: ["#Sale"],
        },
      ],
      "Fresh sweets in Indore",
      sampleDna,
    );
    assert.equal(evaluated[0].hashtags.length, 0);
    assert.equal(evaluated[1].hashtags.length, 0);
    assert.ok(evaluated[1].headline.length <= 40);
  });

  it("flags dropped source prices or discounts as a fidelity warning", () => {
    const evaluated = normalizeAndEvaluateRepurposedPack(
      [
        {
          target: "INSTAGRAM_CAROUSEL_CAPTION",
          headline: "Diwali Box",
          body: "Visit Sharma Sweets in Indore for festive boxes today! WhatsApp us.",
          cta: "WhatsApp now",
          hashtags: ["#SharmaSweets", "#Indore"],
        },
      ],
      "Special Diwali box at ₹1200 with 15% off today only!",
      sampleDna,
    );
    assert.equal(evaluated[0].preservedNumbers, false);
    assert.ok(evaluated[0].warnings.some((w) => w.includes("₹1200")));
  });

  it("renders a clean Markdown repurposed content pack", () => {
    const sourceText = "Flat 20% off on weekend bakery combos at Sharma Sweets.";
    const drafts = buildFallbackRepurposedPack(
      sampleBusiness,
      {
        sourceType: "PRODUCT_LAUNCH",
        sourceTitle: "Weekend Bakery Combo",
        sourceText,
        targets: ["WHATSAPP_BROADCAST", "LINKEDIN_LOCAL_STORY"],
        tone: "URGENT_PROMO",
        targetLanguage: "english",
      },
      sampleDna,
    );
    const evaluated = normalizeAndEvaluateRepurposedPack(drafts, sourceText, sampleDna);
    const md = formatRepurposedPackMarkdown(sampleBusiness.name, "Weekend Bakery Combo", evaluated);
    assert.ok(md.includes("# Repurposed Content Pack — Weekend Bakery Combo"));
    assert.ok(md.includes("## WhatsApp Customer Broadcast"));
    assert.ok(md.includes("## Founder / Brand Story Post"));
  });
});
