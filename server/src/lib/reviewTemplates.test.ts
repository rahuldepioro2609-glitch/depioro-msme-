import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normalizeBrandVoice,
  recommendTemplateCategory,
  renderReviewTemplate,
  STARTER_REVIEW_TEMPLATES,
} from "./reviewTemplates.js";

describe("reviewTemplates", () => {
  it("normalizes brand voice config with safe defaults and deduplicated forbidden phrases", () => {
    const voice = normalizeBrandVoice(
      {
        defaultLanguage: "hindi",
        defaultTone: "professional",
        signature: "  Team Sharma Electronics  ",
        includeEmojis: false,
        forbiddenPhrases: ["cheap", "Cheap", "  discount  ", ""],
      },
      "hinglish",
      "+919876543210",
    );

    assert.equal(voice.defaultLanguage, "hindi");
    assert.equal(voice.defaultTone, "professional");
    assert.equal(voice.signature, "Team Sharma Electronics");
    assert.equal(voice.escalationPhone, "+919876543210");
    assert.equal(voice.includeEmojis, false);
    assert.deepEqual(voice.forbiddenPhrases, ["cheap", "Cheap", "discount"]);
  });

  it("recommends the right template category from rating and review text", () => {
    assert.equal(recommendTemplateCategory(1, "Bad service"), "NEGATIVE_APOLOGY");
    assert.equal(recommendTemplateCategory(2, ""), "NEGATIVE_APOLOGY");
    assert.equal(recommendTemplateCategory(3, "Okay"), "NEUTRAL_3STAR");
    assert.equal(recommendTemplateCategory(5, ""), "NO_TEXT_RATING");
    assert.equal(recommendTemplateCategory(4, "Nice staff"), "POSITIVE_4STAR");
    assert.equal(recommendTemplateCategory(5, "Amazing!"), "POSITIVE_5STAR");
  });

  it("interpolates variables, strips forbidden words/emojis when disabled, and appends signature once", () => {
    const rendered = renderReviewTemplate(
      "Hi {{customer_name}} 🙏 Thanks for {{rating}}★ at {{business_name}} in {{city}}! Call {{phone}} for cheap deals.",
      {
        customerName: "Priya",
        businessName: "Fresh Mart",
        rating: 5,
        city: "Indore",
        phone: "+919999000011",
      },
      {
        includeEmojis: false,
        forbiddenPhrases: ["cheap"],
        signature: "Fresh Mart Care",
      },
    );

    assert.ok(rendered.includes("Hi Priya"));
    assert.ok(rendered.includes("Fresh Mart in Indore"));
    assert.ok(rendered.includes("+919999000011"));
    assert.ok(!rendered.includes("🙏"));
    assert.ok(!rendered.toLowerCase().includes("cheap"));
    assert.ok(rendered.endsWith("— Fresh Mart Care"));
  });

  it("provides multilingual starter templates covering all three Indian MSME languages", () => {
    const langs = new Set(STARTER_REVIEW_TEMPLATES.map((t) => t.language));
    assert.ok(langs.has("hinglish"));
    assert.ok(langs.has("hindi"));
    assert.ok(langs.has("english"));
    assert.ok(STARTER_REVIEW_TEMPLATES.length >= 9);
  });
});
