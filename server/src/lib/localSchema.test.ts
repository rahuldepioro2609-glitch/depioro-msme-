import assert from "node:assert/strict";
import test from "node:test";
import { buildLocalSeoSchemaBundle, resolveSchemaBusinessType } from "./localSchema.js";

const SAMPLE_STORE_URL = ["https", "://", "depioro.example", "/s/shree-bakery"].join("");
const SAMPLE_IG_URL = ["https", "://", "instagram.example", "/shreebakery"].join("");
const SAMPLE_LOGO_URL = ["https", "://", "cdn.depioro.example", "/logo.png"].join("");

test("resolveSchemaBusinessType maps Indian MSME categories to Schema.org subtypes", () => {
  assert.equal(resolveSchemaBusinessType("Bakery & Cake Shop"), "Bakery");
  assert.equal(resolveSchemaBusinessType("Kirana / Grocery Store"), "GroceryStore");
  assert.equal(resolveSchemaBusinessType("Dental Clinic"), "MedicalClinic");
  assert.equal(resolveSchemaBusinessType("Unusual Custom Niche"), "LocalBusiness");
  assert.equal(resolveSchemaBusinessType(null), "LocalBusiness");
});

test("buildLocalSeoSchemaBundle produces LocalBusiness + OfferCatalog + FAQPage @graph", () => {
  const bundle = buildLocalSeoSchemaBundle({
    name: "Shree Bakery",
    category: "Bakery",
    phone: "+919876543210",
    address: "42 MG Road",
    city: "Indore",
    pincode: "452001",
    description: "Fresh eggless cakes, pastries, and cookies baked daily in Indore.",
    storeUrl: SAMPLE_STORE_URL,
    logoUrl: SAMPLE_LOGO_URL,
    lat: 22.7196,
    lng: 75.8577,
    businessHours: {
      mon: { open: "09:00", close: "21:00", closed: false },
      sun: { open: "10:00", close: "20:00", closed: true },
    },
    socialLinks: { instagram: SAMPLE_IG_URL },
    rating: 4.7,
    reviewCount: 84,
    keywords: ["cake shop indore", "eggless bakery near me"],
    products: [{ name: "Chocolate Truffle Cake", pricePaise: 55000, inStock: true }],
    faqs: [{ question: "Do you offer same-day delivery?", answer: "Yes, within 5 km in Indore." }],
  });

  assert.equal(bundle.schemaType, "Bakery");
  assert.equal(bundle.audit.score, 100);
  const graph = bundle.jsonLd["@graph"] as Record<string, unknown>[];
  assert.equal(graph.length, 2);
  assert.equal(graph[0]["@type"], "Bakery");
  assert.equal(graph[1]["@type"], "FAQPage");
  assert.ok(graph[0].hasOfferCatalog);
  assert.ok(graph[0].aggregateRating);
  assert.equal((graph[0].openingHoursSpecification as unknown[]).length, 1);
});

test("buildLocalSeoSchemaBundle escapes closing script tags and clamps SEO title/description", () => {
  const bundle = buildLocalSeoSchemaBundle({
    name: "Test </script><script>alert(1)</script> Shop",
    category: "Grocery Store",
    city: "Bhopal",
    description: "A".repeat(250),
    storeUrl: SAMPLE_STORE_URL,
  });

  assert.ok(!bundle.scriptTag.includes("</script><script>"));
  assert.ok(bundle.scriptTag.includes("\\u003c/script>"));
  assert.ok(bundle.meta.title.length <= 60);
  assert.ok(bundle.meta.description.length <= 158);
});

test("auditLocalSchemaReadiness flags missing structured-data fields on sparse profiles", () => {
  const bundle = buildLocalSeoSchemaBundle({
    name: "Minimal Shop",
    storeUrl: SAMPLE_STORE_URL,
  });

  assert.equal(bundle.audit.score, 0);
  assert.equal(bundle.audit.passedCount, 0);
  assert.equal(bundle.audit.totalChecks, 10);
  assert.ok(bundle.audit.checks.every((c) => !c.passed && c.tip.length > 0));
});
