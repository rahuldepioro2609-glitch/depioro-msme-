import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveStarterBrandDna } from "./contentBrandDna.js";
import {
  buildFallbackStoryboard,
  estimateVoiceoverSeconds,
  formatStoryboardMarkdown,
  normalizeAndEvaluateStoryboard,
  renderHookTemplates,
  renderStoryboardPrintHtml,
} from "./storyboardStudio.js";

const sampleBusiness = {
  name: "Sharma Sweets & Bakery",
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

describe("storyboardStudio", () => {
  it("interpolates hook library templates with business, city, and topic", () => {
    const hooks = renderHookTemplates(sampleBusiness, "Kaju Katli Gift Box", "hinglish");
    assert.equal(hooks.length, 5);
    assert.ok(hooks.some((h) => h.angle === "CURIOSITY" && h.text.includes("Indore") && h.text.includes("Kaju Katli Gift Box")));
    assert.ok(hooks.some((h) => h.angle === "SOCIAL_PROOF" && h.text.includes("Sharma Sweets & Bakery")));
  });

  it("generates and evaluates a 5-slide Instagram Carousel with product spotlight", () => {
    const draft = buildFallbackStoryboard(
      sampleBusiness,
      {
        format: "IG_CAROUSEL",
        topic: "Diwali Dry Fruit Hampers",
        hookAngle: "LOCAL_PRIDE",
        slideCount: 5,
        language: "hinglish",
        products: [{ name: "Royal Kaju Katli 1kg", price: 95000, mrp: 110000 }],
      },
      sampleDna,
    );
    const evaluated = normalizeAndEvaluateStoryboard(draft, sampleDna, "hinglish");
    assert.equal(evaluated.frames.length, 5);
    assert.equal(evaluated.frames[0].role, "HOOK");
    assert.equal(evaluated.frames[1].role, "PRODUCT");
    assert.equal(evaluated.frames[4].role, "CTA");
    assert.equal(evaluated.pacing.status, "STATIC");
    assert.ok(evaluated.quality.score >= 80);
    assert.ok(evaluated.frames[1].bodyText.includes("₹950"));
  });

  it("computes Reel voiceover timing and flags over-length scripts", () => {
    const draft = buildFallbackStoryboard(
      sampleBusiness,
      {
        format: "REEL_SHORT",
        topic: "Fresh Paneer Jalebi Morning Batch",
        durationSec: 30,
        language: "english",
      },
      sampleDna,
    );
    const evaluated = normalizeAndEvaluateStoryboard(draft, sampleDna, "english", 30);
    assert.equal(evaluated.pacing.isVideo, true);
    assert.equal(evaluated.pacing.targetDurationSec, 30);
    assert.equal(evaluated.frames[0].startSec, 0);
    assert.ok(evaluated.pacing.estimatedVoiceoverSec > 0);
    assert.ok(estimateVoiceoverSeconds("One two three four five six seven eight nine ten", "english") >= 2);

    // Over-stuff voiceover to verify TOO_SLOW pacing detection
    const slowDraft = {
      ...draft,
      frames: draft.frames.map((f) => ({
        ...f,
        voiceover: "This is a deliberately long spoken paragraph ".repeat(12),
      })),
    };
    const slowEval = normalizeAndEvaluateStoryboard(slowDraft, sampleDna, "english", 15);
    assert.equal(slowEval.pacing.status, "TOO_SLOW");
  });

  it("renders Markdown shoot sheets and XSS-escaped print HTML", () => {
    const draft = buildFallbackStoryboard(
      sampleBusiness,
      {
        format: "REEL_SHORT",
        topic: "<script>alert(1)</script> Weekend Combo",
        durationSec: 30,
        language: "hinglish",
      },
      sampleDna,
    );
    const evaluated = normalizeAndEvaluateStoryboard(draft, sampleDna, "hinglish", 30);
    const md = formatStoryboardMarkdown(sampleBusiness.name, evaluated);
    assert.ok(md.includes("## Timecoded Reel / Short Shot List"));
    assert.ok(md.includes("Scene 1 [0:00–"));

    const html = renderStoryboardPrintHtml(sampleBusiness.name, evaluated, sampleDna);
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(!html.includes("<script>alert(1)</script>"));
  });
});
