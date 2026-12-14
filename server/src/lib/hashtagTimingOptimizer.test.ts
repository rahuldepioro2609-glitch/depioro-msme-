import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveStarterBrandDna } from "./contentBrandDna.js";
import {
  auditReachReadiness,
  computeBestPostingSlots,
  formatOptimizerCsv,
  generateHashtagMix,
  normalizeHashtagSets,
} from "./hashtagTimingOptimizer.js";

const sampleBusiness = {
  name: "Sharma Sweets",
  city: "Indore",
  category: "Sweet Shop & Bakery",
};

const sampleDna = {
  ...deriveStarterBrandDna({
    name: sampleBusiness.name,
    city: sampleBusiness.city,
    category: sampleBusiness.category,
    phone: "+919876543210",
    aiLanguage: "hinglish",
  }),
  bannedWords: ["cheap"],
};

describe("hashtagTimingOptimizer", () => {
  it("generates a 4-tier hashtag pyramid for Instagram and enforces zero hashtags on GBP", () => {
    const igMix = generateHashtagMix({
      business: sampleBusiness,
      brandDna: sampleDna,
      channel: "INSTAGRAM",
      topic: "Fresh Kaju Katli Diwali Box",
      occasion: "Diwali",
      trackedKeywords: ["best sweet shop indore", "kaju katli near me"],
    });
    assert.equal(igMix.vertical, "FOOD_SWEETS");
    assert.equal(igMix.tiers.length, 4);
    assert.ok(igMix.recommendedTags.length >= 6 && igMix.recommendedTags.length <= 10);
    assert.ok(igMix.tiers[0].tags.some((t) => t.toLowerCase().includes("indore")));
    assert.ok(igMix.localSeoKeywords.includes("best sweet shop indore"));

    const gbpMix = generateHashtagMix({
      business: sampleBusiness,
      brandDna: sampleDna,
      channel: "GBP_UPDATE",
      topic: "Diwali Sweets",
    });
    assert.equal(gbpMix.recommendedTags.length, 0);
    assert.equal(gbpMix.policy.hashtagsAllowed, false);
    assert.ok(gbpMix.localSeoKeywords.length > 0);
  });

  it("audits reach readiness and flags spam tags, missing CTA, and GBP hashtag misuse", () => {
    const good = auditReachReadiness({
      caption: "Fresh Kaju Katli ready in Indore! WhatsApp us to order today.",
      hashtags: ["#Indore", "#IndoreSweets", "#SharmaSweets", "#FreshlyMade", "#DiwaliSpecial", "#ShopLocal"],
      channel: "INSTAGRAM",
      businessCity: "Indore",
      brandDna: sampleDna,
    });
    assert.ok(good.score >= 85);
    assert.equal(good.flaggedSpamTags.length, 0);

    const bad = auditReachReadiness({
      caption: "New item in store",
      hashtags: ["#follow4follow", "#instagood", "#sale"],
      channel: "GBP_UPDATE",
      businessCity: "Indore",
      brandDna: sampleDna,
    });
    assert.ok(bad.score < 60);
    assert.equal(bad.flaggedSpamTags.length, 2);
    assert.equal(bad.checks.find((c) => c.key === "tag_budget")?.passed, false);
  });

  it("computes 5 IST peak posting slots and highlights under-posted day gaps", () => {
    const fixedNow = new Date("2026-12-15T06:00:00+05:30");
    const report = computeBestPostingSlots({
      channel: "INSTAGRAM",
      category: "Sweet Shop",
      recentPublishedDates: [new Date("2026-12-14T18:00:00+05:30")],
      now: fixedNow,
    });
    assert.equal(report.timezone, "Asia/Kolkata");
    assert.equal(report.nextSlots.length, 5);
    assert.equal(report.weeklySummary.length, 7);
    assert.ok(report.nextSlots.every((s) => s.timeIst.endsWith("IST") && s.score >= 70));
  });

  it("normalizes saved hashtag sets and exports formula-safe CSV", () => {
    const sets = normalizeHashtagSets([
      { id: "set1", name: "Festive Pack", channel: "INSTAGRAM", tags: ["diwali", "#Indore", "diwali"] },
      { id: "bad", name: "", channel: "INSTAGRAM", tags: ["#a"] },
    ]);
    assert.equal(sets.length, 1);
    assert.deepEqual(sets[0].tags, ["#diwali", "#Indore"]);

    const mix = generateHashtagMix({
      business: { name: "=SUM(A1)", city: "Indore", category: "Bakery" },
      brandDna: sampleDna,
      channel: "INSTAGRAM",
      topic: "=CMD() Cakes",
    });
    const timing = computeBestPostingSlots({ channel: "INSTAGRAM", category: "Bakery", now: new Date("2026-12-15T06:00:00+05:30") });
    const csv = formatOptimizerCsv(mix, timing);
    assert.ok(csv.includes("HASHTAG_TIER"));
    assert.ok(csv.includes("PEAK_SLOT"));
    assert.ok(!csv.includes('"=CMD()'));
  });
});
