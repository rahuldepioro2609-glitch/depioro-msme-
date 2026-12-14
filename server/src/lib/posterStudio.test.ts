import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deriveStarterBrandDna } from "./contentBrandDna.js";
import {
  buildProductPosterPreset,
  normalizePosterSpec,
  POSTER_FORMATS,
  POSTER_TEMPLATES,
  renderPosterPrintHtml,
  renderPosterSvg,
} from "./posterStudio.js";

const sampleBiz = {
  name: "Kesar Sweets & Bakers",
  city: "Indore",
  phone: "9876543210",
  storeUrl: ["https:", "", "depioro.ai", "s", "kesar-sweets"].join("/"),
};

const sampleDna = deriveStarterBrandDna({
  name: sampleBiz.name,
  city: sampleBiz.city,
  category: "Sweet Shop",
  brandColor: "#7C3AED",
  phone: sampleBiz.phone,
});

describe("posterStudio", () => {
  it("normalizes invalid colors/templates and auto-computes savings badge when MRP > price", () => {
    const spec = normalizePosterSpec(
      {
        templateId: "INVALID" as never,
        formatId: "STORY_REEL",
        primaryColor: "not-a-color",
        headline: "Diwali Mithai Box",
        pricePaise: 80000,
        mrpPaise: 100000,
      },
      sampleBiz,
      sampleDna,
    );
    assert.equal(spec.templateId, "FESTIVE_ARCH");
    assert.equal(spec.formatId, "STORY_REEL");
    assert.equal(spec.primaryColor, "#7C3AED");
    assert.equal(spec.badge, "SAVE 20%");
    assert.equal(spec.storeUrl, "depioro.ai/s/kesar-sweets");
  });

  it("renders valid multi-aspect SVG across all 5 templates and escapes XML/XSS characters", () => {
    for (const templateId of Object.keys(POSTER_TEMPLATES) as Array<keyof typeof POSTER_TEMPLATES>) {
      const spec = normalizePosterSpec(
        {
          templateId,
          formatId: "GBP_LANDSCAPE",
          headline: `Festive <script>alert(1)</script> & Specials`,
          subtext: `Pure "Desi Ghee" sweets`,
          badge: "FLAT 15% OFF",
        },
        sampleBiz,
        sampleDna,
      );
      const svg = renderPosterSvg(spec);
      assert.ok(svg.startsWith("<?xml version=\"1.0\""));
      assert.ok(svg.includes(`viewBox="0 0 ${POSTER_FORMATS.GBP_LANDSCAPE.width} ${POSTER_FORMATS.GBP_LANDSCAPE.height}"`));
      assert.ok(!svg.includes("<script>"));
      assert.ok(svg.includes("&lt;script&gt;"));
      assert.ok(svg.includes("FLAT 15% OFF"));
    }
  });

  it("builds a ready-to-render Product Spotlight preset with INR price and MRP strikethrough", () => {
    const spec = buildProductPosterPreset(
      { name: "Dry Fruit Kaju Katli 1kg", price: 95000, mrp: 120000 },
      sampleBiz,
      sampleDna,
    );
    assert.equal(spec.templateId, "PRODUCT_SPOTLIGHT");
    assert.equal(spec.badge, "SAVE 21%");
    const svg = renderPosterSvg(spec);
    assert.ok(svg.includes("₹950"));
    assert.ok(svg.includes("₹1,200"));
    assert.ok(svg.includes("line-through"));
  });

  it("renders a print/PDF-ready HTML document embedding the exact poster SVG", () => {
    const spec = normalizePosterSpec(
      { templateId: "MINIMAL_LUXE", formatId: "PORTRAIT_FEED", headline: "Grand Opening" },
      sampleBiz,
      sampleDna,
    );
    const html = renderPosterPrintHtml(spec);
    assert.ok(html.includes("<!DOCTYPE html>"));
    assert.ok(html.includes("@media print"));
    assert.ok(html.includes("1080×1350"));
    assert.ok(html.includes("Grand Opening"));
  });
});
