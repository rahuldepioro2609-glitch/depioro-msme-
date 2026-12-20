import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateImpersonationGuard,
  evaluateTenantHealth,
  formatTenantDirectoryCsv,
  issueImpersonationToken,
  verifyImpersonationToken,
  validatePlanOverride,
} from "./adminControlPlane.js";

describe("adminControlPlane (P151)", () => {
  it("scores healthy paid tenants as Grade A and flags archived/suspended/low-credit tenants", () => {
    const healthy = evaluateTenantHealth({
      aiCredits: 250,
      planCode: "PROFESSIONAL",
      subscriptionStatus: "ACTIVE",
      archivedAt: null,
      ownerSuspended: false,
      googleConnected: true,
      facebookConnected: true,
      instagramConnected: true,
      counts: { customers: 25, products: 10, orders: 12, reviews: 8, messages: 15, posts: 6 },
    });
    assert.equal(healthy.grade, "A");
    assert.equal(healthy.score, 100);
    assert.equal(healthy.isAtRisk, false);
    assert.deepEqual(healthy.flags, []);

    const risky = evaluateTenantHealth({
      aiCredits: 4,
      planCode: "STARTER",
      subscriptionStatus: "PAST_DUE",
      archivedAt: new Date().toISOString(),
      ownerSuspended: true,
      googleConnected: false,
      facebookConnected: false,
      instagramConnected: false,
      counts: { customers: 0, products: 0, orders: 0, reviews: 0, messages: 0, posts: 0 },
    });
    assert.equal(risky.grade, "D");
    assert.equal(risky.isAtRisk, true);
    assert.ok(risky.flags.includes("ARCHIVED"));
    assert.ok(risky.flags.includes("OWNER_SUSPENDED"));
    assert.ok(risky.flags.includes("PAST_DUE"));
    assert.ok(risky.flags.includes("LOW_CREDITS"));
    assert.ok(risky.flags.includes("NO_CHANNELS"));
  });

  it("validates plan overrides and enforces mandatory audit reason and bounds", () => {
    const missingReason = validatePlanOverride({ planCode: "BUSINESS", reason: "fix" });
    assert.equal(missingReason.valid, false);

    const noChanges = validatePlanOverride({ reason: "Routine customer support check" });
    assert.equal(noChanges.valid, false);

    const badCredits = validatePlanOverride({ creditDelta: 999_999, reason: "VIP enterprise onboarding grant" });
    assert.equal(badCredits.valid, false);

    const valid = validatePlanOverride({
      planCode: "PROFESSIONAL",
      status: "ACTIVE",
      creditDelta: 250,
      featureOverrides: { "ai.agents": true },
      reason: "Approved partner migration upgrade",
    });
    assert.equal(valid.valid, true);
    assert.equal(valid.normalizedReason, "Approved partner migration upgrade");
  });

  it("enforces impersonation guards and verifies HMAC-SHA256 tokens with TTL expiration", () => {
    const selfCheck = evaluateImpersonationGuard({
      actorUserId: "usr_admin",
      targetUserId: "usr_admin",
      targetUserRole: "OWNER",
      reason: "Debugging dashboard layout",
    });
    assert.equal(selfCheck.allowed, false);
    assert.equal(selfCheck.code, "SELF_IMPERSONATION");

    const superCheck = evaluateImpersonationGuard({
      actorUserId: "usr_admin",
      targetUserId: "usr_other_admin",
      targetUserRole: "SUPER_ADMIN",
      reason: "Investigating billing dispute",
    });
    assert.equal(superCheck.allowed, false);
    assert.equal(superCheck.code, "PRIVILEGED_TARGET");

    const okGuard = evaluateImpersonationGuard({
      actorUserId: "usr_admin",
      targetUserId: "usr_owner",
      targetUserRole: "OWNER",
      reason: "Ticket #SUP-1042 GBP sync check",
      ttlMinutes: 15,
    });
    assert.equal(okGuard.allowed, true);

    const now = 1_700_000_000_000;
    const secret = "test-impersonation-secret-12345";
    const issued = issueImpersonationToken({
      actorUserId: "usr_admin",
      targetUserId: "usr_owner",
      targetBusinessId: "biz_123",
      ttlMinutes: 15,
      secret,
      nowMs: now,
    });
    assert.ok(issued.token.startsWith("dp_imp_"));

    const validRes = verifyImpersonationToken(issued.token, secret, now + 60_000);
    assert.equal(validRes.valid, true);
    if (validRes.valid) {
      assert.equal(validRes.payload.sid, issued.sessionId);
      assert.equal(validRes.payload.bid, "biz_123");
    }

    const tampered = verifyImpersonationToken(`${issued.token}x`, secret, now + 60_000);
    assert.equal(tampered.valid, false);

    const expired = verifyImpersonationToken(issued.token, secret, now + 16 * 60_000);
    assert.equal(expired.valid, false);
    if (!expired.valid) {
      assert.equal(expired.reason, "EXPIRED");
    }
  });

  it("exports tenant directory CSV with OWASP formula-injection neutralization", () => {
    const csv = formatTenantDirectoryCsv([
      {
        id: "biz_1",
        name: '=HYPERLINK("bad","click")',
        city: "Indore",
        category: "Cafe",
        ownerName: "+Admin",
        ownerEmail: "owner@localshop.in",
        ownerPhone: "9876543210",
        planCode: "PROFESSIONAL",
        subscriptionStatus: "ACTIVE",
        aiCredits: 120,
        healthScore: 86,
        healthGrade: "A",
        flags: [],
        archived: false,
        createdAt: "2026-12-20T00:00:00.000Z",
      },
    ]);
    const lines = csv.split("\n");
    assert.equal(lines.length, 2);
    assert.ok(lines[1].includes(`"'=HYPERLINK(""bad"",""click"")"`));
    assert.ok(lines[1].includes("'+Admin"));
  });
});
