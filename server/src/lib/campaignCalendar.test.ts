import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveStarterBrandDna } from "./contentBrandDna.js";
import {
  formatCampaignPlanCsv,
  formatCampaignPlanMarkdown,
  generate30DayCampaignPlan,
  normalizeLocalEvents,
} from "./campaignCalendar.js";

const sampleBiz = {
  name: "Indore Spice House",
  city: "Indore",
  category: "Grocery & Spices",
  phone: "9876543210",
  storeUrl: ["https:", "", "depioro.ai", "s", "indore-spice"].join("/"),
};

const sampleDna = deriveStarterBrandDna({
  name: sampleBiz.name,
  city: sampleBiz.city,
  category: sampleBiz.category,
  phone: sampleBiz.phone,
});

describe("campaignCalendar", () => {
  it("auto-plans a 30-day calendar merging Indian festivals, teasers, custom local events, and evergreen cadence", () => {
    const plan = generate30DayCampaignPlan({
      business: sampleBiz,
      brandDna: sampleDna,
      startDate: "2026-12-15",
      days: 30,
      cadence: "STANDARD",
      customEvents: [
        { id: "anniv", date: "2026-12-20", name: "Store 10th Anniversary", idea: "Thank you sweets for every visitor", theme: "royal" },
      ],
      products: [
        { name: "Malwa Garam Masala 250g", price: 18000, mrp: 22000 },
        { name: "Kashmiri Mirch 500g", price: 32000, mrp: null },
      ],
    });

    assert.equal(plan.days, 30);
    assert.ok(plan.items.length >= 12);
    assert.ok(plan.items.some((i) => i.isFestival && i.occasion === "Christmas"));
    assert.ok(plan.items.some((i) => i.isFestival && i.date === "2026-12-23" && i.pillar === "OFFER"));
    assert.ok(plan.items.some((i) => i.isCustomEvent && i.date === "2026-12-20"));
    assert.ok(plan.items.some((i) => i.pillar === "PRODUCT_SPOTLIGHT" && i.title.includes("Malwa Garam Masala")));
    assert.ok(plan.summary.coverageScore >= 80);
  });

  it("scales post density cleanly across LIGHT, STANDARD, and GROWTH cadences", () => {
    const light = generate30DayCampaignPlan({ business: sampleBiz, brandDna: sampleDna, startDate: "2027-06-01", days: 30, cadence: "LIGHT" });
    const standard = generate30DayCampaignPlan({ business: sampleBiz, brandDna: sampleDna, startDate: "2027-06-01", days: 30, cadence: "STANDARD" });
    const growth = generate30DayCampaignPlan({ business: sampleBiz, brandDna: sampleDna, startDate: "2027-06-01", days: 30, cadence: "GROWTH" });

    assert.ok(light.items.length < standard.items.length);
    assert.ok(standard.items.length < growth.items.length);
  });

  it("normalizes and deduplicates custom local events while filtering invalid dates", () => {
    const events = normalizeLocalEvents([
      { id: "ev1", date: "2027-02-10", name: "Winter Sale", idea: "Clearance", theme: "royal" },
      { id: "ev1", date: "2027-02-10", name: "Duplicate", idea: "Skip", theme: "fresh" },
      { id: "bad", date: "not-a-date", name: "Invalid", idea: "Skip", theme: "festive" },
      { id: "ev2", date: "2027-01-20", name: "Republic Week", idea: "Early deal", theme: "invalid" },
    ]);
    assert.equal(events.length, 2);
    assert.equal(events[0].date, "2027-01-20");
    assert.equal(events[0].theme, "festive");
  });

  it("exports formula-safe CSV and structured Markdown table", () => {
    const plan = generate30DayCampaignPlan({
      business: sampleBiz,
      brandDna: sampleDna,
      startDate: "2026-12-15",
      days: 14,
      cadence: "LIGHT",
      customEvents: [{ id: "f1", date: "2026-12-18", name: "=SUM(A1:A5) Promo", idea: "Test", theme: "fresh" }],
    });
    const csv = formatCampaignPlanCsv(plan);
    assert.ok(csv.includes("\"'=SUM(A1:A5) Promo\""));
    const md = formatCampaignPlanMarkdown(sampleBiz.name, plan);
    assert.ok(md.includes("# 14-Day Campaign Calendar — Indore Spice House"));
    assert.ok(md.includes("| Date | Day | Pillar | Channel | Title |"));
  });
});
