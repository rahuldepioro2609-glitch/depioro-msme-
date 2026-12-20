import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeRolloutBucket,
  DEFAULT_FEATURE_FLAGS,
  evaluateFeatureFlag,
  formatFeatureFlagsCsv,
  normalizeFeatureFlagsStore,
  summarizeFeatureFlags,
  validateFeatureFlagInput,
} from "./adminFeatureFlags.js";

describe("adminFeatureFlags", () => {
  it("validates flag keys, clamps rollout percentages, and deduplicates plans/IDs", () => {
    const bad = validateFeatureFlagInput({ key: "Bad Key!", name: "Test" });
    assert.equal(bad.valid, false);

    const ok = validateFeatureFlagInput({
      key: "  new_billing_ui  ",
      name: "New Billing UI",
      description: "Redesigned checkout",
      enabled: true,
      rolloutPercentage: 150,
      targetPlans: ["starter", "STARTER", "INVALID", "business"],
      allowBusinessIds: ["b1", "b1", "b2", ""],
      denyBusinessIds: ["b9"],
    });
    assert.equal(ok.valid, true);
    if (!ok.valid) return;
    assert.equal(ok.record.key, "new_billing_ui");
    assert.equal(ok.record.rolloutPercentage, 100);
    assert.deepEqual(ok.record.targetPlans, ["STARTER", "BUSINESS"]);
    assert.deepEqual(ok.record.allowBusinessIds, ["b1", "b2"]);
    assert.deepEqual(ok.record.denyBusinessIds, ["b9"]);
  });

  it("computes deterministic sticky rollout buckets in 0..99", () => {
    const b1 = computeRolloutBucket("geogrid_7x7_scans", "biz_alpha");
    const b2 = computeRolloutBucket("geogrid_7x7_scans", "biz_alpha");
    assert.equal(b1, b2);
    assert.ok(b1 >= 0 && b1 < 100);

    let inCount = 0;
    for (let i = 0; i < 200; i += 1) {
      if (computeRolloutBucket("staged_test", `biz_${i}`) < 50) inCount += 1;
    }
    assert.ok(inCount > 60 && inCount < 140, `Expected roughly 50% bucket distribution, got ${inCount}/200`);
  });

  it("enforces precedence: kill switch > deny list > allow list > plan filter > rollout %", () => {
    const base = {
      key: "beta_feature",
      name: "Beta",
      description: "",
      enabled: true,
      rolloutPercentage: 50,
      targetPlans: ["BUSINESS"],
      allowBusinessIds: ["biz_allow"],
      denyBusinessIds: ["biz_deny"],
      updatedAt: "2026-12-20T00:00:00.000Z",
      updatedById: null,
    };

    assert.equal(evaluateFeatureFlag({ ...base, enabled: false }, { businessId: "biz_allow", planCode: "BUSINESS" }).reason, "KILL_SWITCH_OFF");
    assert.equal(evaluateFeatureFlag({ ...base, allowBusinessIds: ["biz_deny"] }, { businessId: "biz_deny", planCode: "BUSINESS" }).reason, "DENY_LIST");
    assert.equal(evaluateFeatureFlag(base, { businessId: "biz_allow", planCode: "FREE" }).reason, "ALLOW_LIST");
    assert.equal(evaluateFeatureFlag(base, { businessId: "biz_other", planCode: "FREE" }).reason, "PLAN_EXCLUDED");
    assert.equal(evaluateFeatureFlag({ ...base, rolloutPercentage: 100 }, { businessId: "biz_other", planCode: "BUSINESS" }).reason, "FULL_ROLLOUT");
    assert.equal(evaluateFeatureFlag({ ...base, rolloutPercentage: 0 }, { businessId: "biz_other", planCode: "BUSINESS" }).reason, "ROLLOUT_ZERO");
  });

  it("normalizes default flags, summarizes state, and neutralizes OWASP CSV formulas", () => {
    const defaults = normalizeFeatureFlagsStore(null);
    assert.equal(defaults.length, DEFAULT_FEATURE_FLAGS.length);
    const summary = summarizeFeatureFlags(defaults);
    assert.equal(summary.total, defaults.length);
    assert.ok(summary.staged >= 1);

    const csv = formatFeatureFlagsCsv([{ ...defaults[0], name: "=CMD|' /C calc'!A0" }]);
    assert.ok(csv.includes("'=CMD|"));
  });
});
