import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateAnnualWebsiteAppPerk } from "./annualBundlePerk.js";

describe("annualBundlePerk", () => {
  it("unlocks free website, custom domain, and PWA app on active paid annual plans", () => {
    const result = evaluateAnnualWebsiteAppPerk({
      planCode: "STARTER",
      billingCycle: "ANNUAL",
      subscriptionStatus: "ACTIVE",
      slug: "sharma-bakery",
    });

    assert.equal(result.eligible, true);
    assert.equal(result.freeWebsiteStorefront, true);
    assert.equal(result.freeCustomDomain, true);
    assert.equal(result.freeInstallablePwaApp, true);
    assert.equal(result.websitePath, "/s/sharma-bakery");
    assert.equal(result.upgradeCtaPath, null);
  });

  it("denies bonus for monthly, free, or past-due subscriptions with upgrade guidance", () => {
    const monthly = evaluateAnnualWebsiteAppPerk({
      planCode: "STARTER",
      billingCycle: "MONTHLY",
      subscriptionStatus: "ACTIVE",
    });
    assert.equal(monthly.eligible, false);
    assert.equal(monthly.upgradeCtaPath, "/billing");

    const freeAnnual = evaluateAnnualWebsiteAppPerk({
      planCode: "FREE",
      billingCycle: "ANNUAL",
      subscriptionStatus: "ACTIVE",
    });
    assert.equal(freeAnnual.eligible, false);

    const pastDue = evaluateAnnualWebsiteAppPerk({
      planCode: "BUSINESS",
      billingCycle: "ANNUAL",
      subscriptionStatus: "PAST_DUE",
    });
    assert.equal(pastDue.eligible, false);
    assert.match(pastDue.reason, /PAST_DUE/);
  });
});
