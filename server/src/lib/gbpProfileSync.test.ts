import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildLocalImportPatch,
  computeGbpProfileDrift,
  evaluateGbpCompleteness,
  type GbpLocationProfile,
} from "./gbpProfileSync.js";

const SAMPLE_SITE = ["https", "://", "www.depioro.example", "/"].join("");
const SAMPLE_MAPS = ["https", "://", "maps.example", "/?cid=123"].join("");
const SAMPLE_REVIEW = ["https", "://", "review.example", "/r/sample"].join("");

const SAMPLE_REMOTE: GbpLocationProfile = {
  location: "locations/123",
  title: "Depioro Coffee House",
  primaryCategory: "Coffee shop",
  additionalCategories: ["Bakery"],
  phone: "+91 98765 43210",
  websiteUri: SAMPLE_SITE,
  description: "Specialty coffee roasters and fresh bakery serving Vijay Nagar, Indore with dine-in and doorstep delivery.",
  address: "14 AB Road, Vijay Nagar",
  city: "Indore",
  pincode: "452010",
  hasHours: true,
  hoursDaysCount: 7,
  placeId: "ChIJ_sample",
  mapsUri: SAMPLE_MAPS,
  newReviewUri: SAMPLE_REVIEW,
};

describe("gbpProfileSync", () => {
  it("detects NAP matches across phone and URL formatting differences", () => {
    const report = computeGbpProfileDrift(
      {
        name: "Depioro Coffee House",
        category: "Coffee shop",
        phone: "9876543210",
        websiteUrl: ["https", "://", "depioro.example"].join(""),
        description: SAMPLE_REMOTE.description,
        address: "14 AB Road, Vijay Nagar",
        city: "Indore",
        pincode: "452010",
        businessHours: {},
      },
      SAMPLE_REMOTE,
    );

    assert.equal(report.driftCount, 0);
    assert.equal(report.missingLocalCount, 0);
    assert.equal(report.missingGoogleCount, 0);
    assert.ok(report.fields.every((f) => f.status === "MATCH"));
  });

  it("flags NAP drift and missing local fields accurately", () => {
    const report = computeGbpProfileDrift(
      {
        name: "Depioro Cafe",
        category: null,
        phone: "+919876543210",
        websiteUrl: null,
        description: null,
        address: "14 AB Road, Vijay Nagar",
        city: "Indore",
        pincode: "452010",
        businessHours: null,
      },
      SAMPLE_REMOTE,
    );

    assert.equal(report.driftCount, 1);
    assert.equal(report.missingLocalCount, 3);
    assert.equal(report.fields.find((f) => f.field === "name")?.status, "DRIFT");
    assert.equal(report.fields.find((f) => f.field === "category")?.status, "MISSING_LOCAL");
  });

  it("scores GBP profile completeness across 7 weighted pillars", () => {
    const full = evaluateGbpCompleteness(SAMPLE_REMOTE);
    assert.equal(full.score, 100);
    assert.equal(full.grade, "EXCELLENT");

    const partial = evaluateGbpCompleteness({
      title: "Depioro Cafe",
      primaryCategory: "Cafe",
      phone: "9876543210",
      address: null,
      websiteUri: null,
      description: "Short bio here for shop",
      hasHours: false,
    });
    assert.equal(partial.score, 53);
    assert.equal(partial.grade, "NEEDS_WORK");
    assert.equal(partial.checks.find((c) => c.key === "hours")?.ok, false);
  });

  it("builds a whitelisted local business import patch for selected GBP fields only", () => {
    const patch = buildLocalImportPatch(SAMPLE_REMOTE, ["category", "description", "address", "googleReviewUrl"]);
    assert.equal(patch.category, "Coffee shop");
    assert.equal(patch.address, "14 AB Road, Vijay Nagar");
    assert.equal(patch.city, "Indore");
    assert.equal(patch.pincode, "452010");
    assert.equal(patch.googleReviewUrl, SAMPLE_REVIEW);
    assert.equal("name" in patch, false);
    assert.equal("websiteUrl" in patch, false);
  });
});
