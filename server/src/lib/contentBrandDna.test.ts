import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  auditCaptionAgainstBrandDna,
  buildBrandDnaPromptContext,
  deriveStarterBrandDna,
  evaluateBrandDnaCompleteness,
  normalizeContentBrandDna,
} from "./contentBrandDna.js";

describe("contentBrandDna", () => {
  it("normalizes colors, deduplicates hashtags with # prefix, and enforces safe fallbacks", () => {
    const dna = normalizeContentBrandDna(
      {
        voiceTone: "invalid-tone",
        primaryColor: "not-a-hex",
        secondaryColor: "#10b981",
        brandHashtags: ["IndoreCafe", "#indorecafe", "Coffee Lovers!", "###Fresh"],
        uspPoints: ["Pure Arabica", "pure arabica", "Free WiFi"],
        bannedWords: ["Cheapest", "cheapest"],
      },
      { name: "Spice Cafe", brandColor: "#7c3aed", aiLanguage: "hinglish" },
    );

    assert.equal(dna.voiceTone, "warm");
    assert.equal(dna.primaryColor, "#7C3AED");
    assert.equal(dna.secondaryColor, "#10B981");
    assert.deepEqual(dna.brandHashtags, ["#IndoreCafe", "#CoffeeLovers", "#Fresh"]);
    assert.deepEqual(dna.uspPoints, ["Pure Arabica", "Free WiFi"]);
    assert.deepEqual(dna.bannedWords, ["Cheapest"]);
  });

  it("scores Brand DNA completeness and derives smart Indian MSME starter defaults", () => {
    const emptyDna = normalizeContentBrandDna({}, { name: "Demo Shop" });
    const emptyScore = evaluateBrandDnaCompleteness(emptyDna);
    assert.equal(emptyScore.score, 0);
    assert.equal(emptyScore.grade, "D");
    assert.equal(emptyScore.missingTips.length, 7);

    const starter = deriveStarterBrandDna({
      name: "Indore Spice Cafe",
      category: "Cafe",
      city: "Indore",
      brandColor: "#4F46E5",
      phone: "9826012345",
      aiLanguage: "hinglish",
    });
    const fullScore = evaluateBrandDnaCompleteness(starter);
    assert.equal(fullScore.score, 100);
    assert.equal(fullScore.grade, "A+");
    assert.equal(fullScore.missingTips.length, 0);
    assert.ok(starter.brandHashtags.includes("#IndoreSpiceCafe"));
  });

  it("compiles compact AI prompt memory context with tone, USPs, offers, hashtags, and banned words", () => {
    const starter = deriveStarterBrandDna({
      name: "Indore Spice Cafe",
      category: "Cafe",
      city: "Indore",
    });
    const prompt = buildBrandDnaPromptContext(
      { name: "Indore Spice Cafe", city: "Indore", category: "Cafe" },
      starter,
    );

    assert.ok(prompt.includes("BRAND DNA FOR INDORE SPICE CAFE (Indore)"));
    assert.ok(prompt.includes("Voice tone: warm"));
    assert.ok(prompt.includes("Key USPs:"));
    assert.ok(prompt.includes("STRICTLY AVOID"));
    assert.ok(prompt.includes("#IndoreSpiceCafe"));
  });

  it("audits captions against banned words, emoji density, and brand hashtag alignment", () => {
    const dna = normalizeContentBrandDna({
      emojiDensity: "NONE",
      brandHashtags: ["#SpiceCafe"],
      bannedWords: ["cheapest", "guaranteed #1"],
    });

    const bad = auditCaptionAgainstBrandDna(
      "We are the cheapest cafe in town 🔥🎉",
      ["#coffee"],
      dna,
    );
    assert.equal(bad.passed, false);
    assert.deepEqual(bad.bannedViolations, ["cheapest"]);
    assert.ok(bad.issues.some((i) => i.includes("Emoji density")));

    const good = auditCaptionAgainstBrandDna(
      "Freshly brewed artisanal coffee waiting for you at Spice Cafe today. Visit us on MG Road!",
      ["#SpiceCafe", "#IndoreCoffee"],
      dna,
    );
    assert.equal(good.passed, true);
    assert.equal(good.score, 100);
    assert.deepEqual(good.matchedBrandHashtags, ["#SpiceCafe"]);
  });
});
