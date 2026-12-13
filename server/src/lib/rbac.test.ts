import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import { WORKSPACE_ROLE_META, hasWorkspacePermission, type WorkspaceRole } from "@depioro/shared";
import { computeInviteExpiry, evaluateInviteEligibility, maskInviteEmail } from "./invites.js";
import { requireWorkspacePermission, requireWorkspaceRole, resolveRequestWorkspaceRole } from "./rbac.js";

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    userId: "user_1",
    business: { id: "biz_1", ownerId: "owner_1" } as Request["business"],
    ...overrides,
  } as Request;
}

test("requireWorkspaceRole enforces minimum role hierarchy and owner fallback", () => {
  const guard = requireWorkspaceRole("MANAGER");
  let passed = false;
  guard(makeReq({ workspaceRole: "ADMIN" }), {} as Response, () => {
    passed = true;
  });
  assert.equal(passed, true);

  // Legacy owner without explicit workspaceRole still resolves to OWNER
  const ownerReq = makeReq({ userId: "owner_1", workspaceRole: undefined });
  assert.equal(resolveRequestWorkspaceRole(ownerReq), "OWNER");
  let ownerPassed = false;
  guard(ownerReq, {} as Response, () => {
    ownerPassed = true;
  });
  assert.equal(ownerPassed, true);

  // STAFF is blocked by MANAGER guard
  assert.throws(
    () => guard(makeReq({ workspaceRole: "STAFF" }), {} as Response, () => undefined),
    (err: unknown) => Boolean(err && typeof err === "object" && "status" in err && (err as { status: number }).status === 403),
  );
});

test("requireWorkspacePermission enforces granular workspace capabilities", () => {
  const billingGuard = requireWorkspacePermission("workspace.billing");
  const opsGuard = requireWorkspacePermission("workspace.operations.write");

  let adminBillingOk = false;
  billingGuard(makeReq({ workspaceRole: "ADMIN" }), {} as Response, () => {
    adminBillingOk = true;
  });
  assert.equal(adminBillingOk, true);

  assert.throws(
    () => billingGuard(makeReq({ workspaceRole: "MANAGER" }), {} as Response, () => undefined),
    (err: unknown) => Boolean(err && typeof err === "object" && "status" in err && (err as { status: number }).status === 403),
  );

  let staffOpsOk = false;
  opsGuard(makeReq({ workspaceRole: "STAFF" }), {} as Response, () => {
    staffOpsOk = true;
  });
  assert.equal(staffOpsOk, true);

  assert.throws(
    () => opsGuard(makeReq({ workspaceRole: "VIEWER" }), {} as Response, () => undefined),
    (err: unknown) => Boolean(err && typeof err === "object" && "status" in err && (err as { status: number }).status === 403),
  );
});

test("evaluateInviteEligibility enforces status, expiry, and email matching", () => {
  assert.equal(maskInviteEmail("manager@shop.local"), "ma***@shop.local");
  const now = Date.now();
  const validUntil = computeInviteExpiry(now);
  assert.deepEqual(
    evaluateInviteEligibility({ status: "PENDING", expiresAt: validUntil, inviteEmail: "staff@shop.local", userEmail: "STAFF@shop.local", now }),
    { ok: true },
  );
  const expired = evaluateInviteEligibility({ status: "PENDING", expiresAt: new Date(now - 10), inviteEmail: "staff@shop.local", userEmail: "staff@shop.local", now });
  assert.equal(expired.ok, false);
  const revoked = evaluateInviteEligibility({ status: "REVOKED", expiresAt: validUntil, inviteEmail: "staff@shop.local", userEmail: "staff@shop.local", now });
  assert.equal(revoked.ok, false);
  const mismatch = evaluateInviteEligibility({ status: "PENDING", expiresAt: validUntil, inviteEmail: "a@shop.local", userEmail: "b@shop.local", now });
  assert.equal(mismatch.ok, false);
});

test("shared RBAC matrix aligns UI guard permissions across all 6 workspace roles", () => {
  const allRoles: WorkspaceRole[] = ["OWNER", "ADMIN", "MANAGER", "MARKETER", "STAFF", "VIEWER"];
  for (const role of allRoles) {
    assert.ok(WORKSPACE_ROLE_META[role].label.length > 0);
    assert.equal(hasWorkspacePermission(role, "workspace.view"), true);
  }
  // Billing & business settings edit are restricted to OWNER & ADMIN
  assert.equal(hasWorkspacePermission("OWNER", "workspace.billing"), true);
  assert.equal(hasWorkspacePermission("ADMIN", "workspace.billing"), true);
  assert.equal(hasWorkspacePermission("MANAGER", "workspace.billing"), false);
  assert.equal(hasWorkspacePermission("OWNER", "workspace.edit"), true);
  assert.equal(hasWorkspacePermission("ADMIN", "workspace.edit"), true);
  assert.equal(hasWorkspacePermission("MANAGER", "workspace.edit"), false);
  // Role-specific domain separation for nav guards
  assert.equal(hasWorkspacePermission("MARKETER", "workspace.marketing.manage"), true);
  assert.equal(hasWorkspacePermission("MARKETER", "workspace.operations.write"), false);
  assert.equal(hasWorkspacePermission("STAFF", "workspace.operations.write"), true);
  assert.equal(hasWorkspacePermission("STAFF", "workspace.marketing.manage"), false);
  // VIEWER is strictly read-only
  assert.equal(hasWorkspacePermission("VIEWER", "workspace.marketing.manage"), false);
  assert.equal(hasWorkspacePermission("VIEWER", "workspace.operations.write"), false);
});
