import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertFeatureAllowed,
  assertQuotaAvailable,
  buildEntitlementSnapshot,
} from "./entitlements.js";
import { HttpError } from "./http.js";

describe("workspace entitlements", () => {
  it("builds plan entitlement snapshot with accurate usage and remaining quotas", () => {
    const snap = buildEntitlementSnapshot({
      businessId: "biz_1",
      planCode: "STARTER",
      planName: "Starter",
      aiCredits: 240,
      usage: { members: 3, apiKeys: 2, webhooks: 1, businesses: 1 },
    });

    assert.equal(snap.planCode, "STARTER");
    assert.equal(snap.quotas.members.limit, 5);
    assert.equal(snap.quotas.members.remaining, 2);
    assert.equal(snap.quotas.members.exceeded, false);
    assert.equal(snap.quotas.monthlyCredits, 300);

    const auditExport = snap.features.find((f) => f.key === "workspace.audit_export");
    const multiBranch = snap.features.find((f) => f.key === "workspace.multi_branch");
    assert.equal(auditExport?.enabled, true);
    assert.equal(auditExport?.overridden, false);
    assert.equal(multiBranch?.enabled, false);
  });

  it("applies per-workspace featureOverrides over plan defaults and ignores unknown keys", () => {
    const snap = buildEntitlementSnapshot({
      businessId: "biz_2",
      planCode: "FREE",
      planName: "Free",
      aiCredits: 50,
      featureOverrides: {
        "workspace.audit_export": true,
        "workspace.api_keys": false,
        "unknown.flag": true,
      },
      usage: { members: 1, apiKeys: 0, webhooks: 0, businesses: 1 },
    });

    assert.deepEqual(snap.overrides, {
      "workspace.audit_export": true,
      "workspace.api_keys": false,
    });
    assert.equal(snap.features.find((f) => f.key === "workspace.audit_export")?.enabled, true);
    assert.equal(snap.features.find((f) => f.key === "workspace.audit_export")?.overridden, true);
    assert.equal(snap.features.find((f) => f.key === "workspace.api_keys")?.enabled, false);
  });

  it("blocks unentitled features with HTTP 402 and structured upgrade details", () => {
    const freeSnap = buildEntitlementSnapshot({
      businessId: "biz_3",
      planCode: "FREE",
      planName: "Free",
      aiCredits: 50,
      usage: { members: 1, apiKeys: 0, webhooks: 0, businesses: 1 },
    });

    assert.doesNotThrow(() => assertFeatureAllowed(freeSnap, "workspace.rbac"));
    assert.throws(
      () => assertFeatureAllowed(freeSnap, "workspace.multi_branch"),
      (err: unknown) => {
        assert.ok(err instanceof HttpError);
        assert.equal(err.status, 402);
        assert.equal((err.details as Record<string, unknown>)?.requiredPlan, "PROFESSIONAL");
        return true;
      },
    );
  });

  it("enforces quota limits with HTTP 402 when usage reaches plan cap", () => {
    const snap = buildEntitlementSnapshot({
      businessId: "biz_4",
      planCode: "FREE",
      planName: "Free",
      aiCredits: 50,
      usage: { members: 2, apiKeys: 1, webhooks: 2, businesses: 1 },
    });

    assert.doesNotThrow(() => assertQuotaAvailable(snap, "apiKeys"));
    assert.throws(
      () => assertQuotaAvailable(snap, "members"),
      (err: unknown) => {
        assert.ok(err instanceof HttpError);
        assert.equal(err.status, 402);
        assert.equal((err.details as Record<string, unknown>)?.resource, "members");
        return true;
      },
    );
    assert.throws(() => assertQuotaAvailable(snap, "webhooks"));
  });
});
