import assert from "node:assert/strict";
import test from "node:test";
import { computeBusinessActivation } from "./activation.js";

test("computeBusinessActivation returns 0% and recommends profile step for empty business", () => {
  const res = computeBusinessActivation({
    hasProfileBasics: false,
    hasGoogleConnected: false,
    customerCount: 0,
    productCount: 0,
    socialPostCount: 0,
    campaignCount: 0,
    storeEnabled: false,
    hasStoreSlug: false,
  });

  assert.equal(res.score, 0);
  assert.equal(res.completedCount, 0);
  assert.equal(res.totalCount, 6);
  assert.equal(res.isLaunchReady, false);
  assert.equal(res.nextStep?.id, "profile");
});

test("computeBusinessActivation computes weighted score and prioritizes next incomplete milestone", () => {
  const res = computeBusinessActivation({
    hasProfileBasics: true,
    hasGoogleConnected: false,
    customerCount: 12,
    productCount: 5,
    socialPostCount: 0,
    campaignCount: 1,
    storeEnabled: true,
    hasStoreSlug: true,
  });

  // 15 (profile) + 15 (customers) + 15 (products) + 15 (marketing) + 15 (store) = 75
  assert.equal(res.score, 75);
  assert.equal(res.completedCount, 5);
  assert.equal(res.isLaunchReady, false);
  assert.equal(res.nextStep?.id, "google");
});

test("computeBusinessActivation marks business launch-ready at 100% with no remaining nextStep", () => {
  const res = computeBusinessActivation({
    hasProfileBasics: true,
    hasGoogleConnected: true,
    customerCount: 1,
    productCount: 1,
    socialPostCount: 1,
    campaignCount: 0,
    storeEnabled: true,
    hasStoreSlug: true,
  });

  assert.equal(res.score, 100);
  assert.equal(res.completedCount, 6);
  assert.equal(res.isLaunchReady, true);
  assert.equal(res.nextStep, null);
});
