import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request, Response } from "express";
import { evaluateApiKeyState, generateApiKey } from "./apiKeys.js";
import { assertFeatureAllowed, assertQuotaAvailable, buildEntitlementSnapshot } from "./entitlements.js";
import { HttpError } from "./http.js";
import { evaluateInviteEligibility } from "./invites.js";
import { requireWorkspacePermission } from "./rbac.js";
import { getMultiTenancyPosture } from "./tenancyPosture.js";
import { evaluateArchiveWorkspace, evaluateOwnershipTransfer } from "./workspaceLifecycle.js";
import { generateWebhookSecret, signWebhookPayload, verifyWebhookSignature } from "./workspaceWebhooks.js";

function runMiddleware(mw: ReturnType<typeof requireWorkspacePermission>, req: Partial<Request>): Promise<unknown> {
  return new Promise((resolve) => {
    try {
      mw(req as Request, {} as Response, (err?: unknown) => resolve(err ?? null));
    } catch (err) {
      resolve(err);
    }
  });
}

describe("Stage 04 multi-tenancy isolation and posture suite", () => {
  it("reports Stage 04 core multi-tenancy controls active with bounded score", () => {
    const posture = getMultiTenancyPosture();
    assert.equal(posture.maxScore, 100);
    assert.ok(posture.score >= 90 && posture.score <= 100);
    assert.equal(posture.controls.granularWorkspaceRbac, true);
    assert.equal(posture.controls.privilegeEscalationGuard, true);
    assert.equal(posture.controls.archivedWorkspaceIsolation, true);
    assert.equal(posture.controls.scopedApiKeysNonEscalating, true);
    assert.equal(posture.controls.outboundWebhooksHmacAndSsrf, true);
    assert.equal(posture.controls.planEntitlementsAndQuotas, true);
    assert.equal(posture.summary.rolesCount, 6);
    assert.ok(posture.summary.featuresCount >= 7);
  });

  it("enforces workspace RBAC boundaries and fails closed without tenant context", async () => {
    const editGuard = requireWorkspacePermission("workspace.edit");
    const billingGuard = requireWorkspacePermission("workspace.billing");
    const deleteGuard = requireWorkspacePermission("workspace.delete");

    const noBizErr = await runMiddleware(editGuard, { userId: "u_1" });
    assert.ok(noBizErr instanceof HttpError);

    const viewerEditErr = await runMiddleware(editGuard, {
      userId: "u_viewer",
      business: { id: "biz_a", ownerId: "u_owner" } as Request["business"],
      workspaceRole: "VIEWER",
    });
    assert.ok(viewerEditErr instanceof HttpError);
    assert.equal(viewerEditErr.status, 403);

    const managerBillingErr = await runMiddleware(billingGuard, {
      userId: "u_mgr",
      business: { id: "biz_a", ownerId: "u_owner" } as Request["business"],
      workspaceRole: "MANAGER",
    });
    assert.ok(managerBillingErr instanceof HttpError);
    assert.equal(managerBillingErr.status, 403);

    const adminDeleteErr = await runMiddleware(deleteGuard, {
      userId: "u_admin",
      business: { id: "biz_a", ownerId: "u_owner" } as Request["business"],
      workspaceRole: "ADMIN",
    });
    assert.ok(adminDeleteErr instanceof HttpError);
    assert.equal(adminDeleteErr.status, 403);

    const ownerDeleteErr = await runMiddleware(deleteGuard, {
      userId: "u_owner",
      business: { id: "biz_a", ownerId: "u_owner" } as Request["business"],
      workspaceRole: "OWNER",
    });
    assert.equal(ownerDeleteErr, null);
  });

  it("isolates scoped API keys and blocks revoked, expired, or under-scoped tokens", () => {
    const key = generateApiKey();
    assert.ok(key.rawKey.startsWith("dp_live_"));

    const allowed = evaluateApiKeyState({
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      scopes: ["orders:read"],
      requiredScope: "orders:read",
    });
    assert.equal(allowed.ok, true);

    const underScoped = evaluateApiKeyState({
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      scopes: ["orders:read"],
      requiredScope: "orders:write",
    });
    assert.equal(underScoped.ok, false);

    const revoked = evaluateApiKeyState({
      revokedAt: new Date(),
      expiresAt: null,
      scopes: ["orders:read"],
      requiredScope: "orders:read",
    });
    assert.equal(revoked.ok, false);
  });

  it("blocks cross-tenant ownership takeover, archive bypass, and cross-email invite hijacking", () => {
    const takeover = evaluateOwnershipTransfer({
      currentOwnerId: "u_owner",
      actorUserId: "u_admin",
      targetUserId: "u_admin",
      targetMemberExists: true,
      workspaceArchived: false,
      workspaceName: "Depioro Cafe",
      confirmName: "Depioro Cafe",
    });
    assert.equal(takeover.ok, false);

    const archiveBadName = evaluateArchiveWorkspace({
      ownerId: "u_owner",
      actorUserId: "u_owner",
      alreadyArchived: false,
      workspaceName: "Depioro Cafe",
      confirmName: "Wrong Name",
    });
    assert.equal(archiveBadName.ok, false);

    const hijackInvite = evaluateInviteEligibility({
      status: "PENDING",
      expiresAt: new Date(Date.now() + 3_600_000),
      inviteEmail: "alice@tenant-a.com",
      userEmail: "bob@tenant-b.com",
    });
    assert.equal(hijackInvite.ok, false);
    assert.equal(hijackInvite.code, "EMAIL_MISMATCH");
  });

  it("isolates tenant webhook signing secrets and enforces plan entitlement boundaries", () => {
    const tenantA = generateWebhookSecret();
    const tenantB = generateWebhookSecret();
    const payload = JSON.stringify({ event: "order.created", businessId: "biz_a" });
    const ts = 1_750_000_000;
    const sigA = signWebhookPayload(tenantA.rawSecret, ts, payload);

    assert.equal(verifyWebhookSignature(tenantA.rawSecret, sigA, payload, ts + 5), true);
    assert.equal(verifyWebhookSignature(tenantB.rawSecret, sigA, payload, ts + 5), false);

    const freeSnap = buildEntitlementSnapshot({
      businessId: "biz_a",
      planCode: "FREE",
      planName: "Free",
      aiCredits: 50,
      usage: { members: 2, apiKeys: 2, webhooks: 2, businesses: 1 },
    });
    assert.throws(() => assertFeatureAllowed(freeSnap, "workspace.audit_export"));
    assert.throws(() => assertQuotaAvailable(freeSnap, "webhooks"));

    const overriddenSnap = buildEntitlementSnapshot({
      businessId: "biz_a",
      planCode: "FREE",
      planName: "Free",
      aiCredits: 50,
      featureOverrides: { "workspace.audit_export": true },
      usage: { members: 1, apiKeys: 0, webhooks: 0, businesses: 1 },
    });
    assert.doesNotThrow(() => assertFeatureAllowed(overriddenSnap, "workspace.audit_export"));
  });
});
