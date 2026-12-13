import assert from "node:assert/strict";
import test from "node:test";
import {
  DEPIORO_BRAND,
  DEPIORO_DARK_COLORS,
  DEPIORO_RADII,
  ERROR_CODES,
  PLAN_CODES,
  canAssignWorkspaceRole,
  evaluatePasswordStrength,
  evaluateQuota,
  hasMinimumWorkspaceRole,
  hasWorkspacePermission,
  isValidEmail,
  isValidGstin,
  isWorkspaceFeatureEnabled,
  normalizeIndianPhone,
  paiseToRupees,
  resolveWorkspaceEntitlements,
  rupeesToPaise,
} from "../dist/index.js";

test("normalizeIndianPhone normalizes 10, 11, and 12 digit Indian numbers", () => {
  assert.equal(normalizeIndianPhone("9876543210"), "+919876543210");
  assert.equal(normalizeIndianPhone("09876543210"), "+919876543210");
  assert.equal(normalizeIndianPhone("+91 98765-43210"), "+919876543210");
  assert.equal(normalizeIndianPhone("1234567890"), null);
  assert.equal(normalizeIndianPhone("98765"), null);
});

test("isValidEmail and isValidGstin validate standard formats", () => {
  assert.equal(isValidEmail("founder@depioro.ai"), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(isValidGstin("23AABCU9603R1ZM"), true);
  assert.equal(isValidGstin("INVALID123"), false);
});

test("paiseToRupees and rupeesToPaise avoid float drift", () => {
  assert.equal(rupeesToPaise(499.99), 49999);
  assert.equal(paiseToRupees(49999), 499.99);
});

test("shared enums, error codes, and brand tokens are exported", () => {
  assert.deepEqual(PLAN_CODES, ["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]);
  assert.equal(ERROR_CODES.INSUFFICIENT_CREDITS, "INSUFFICIENT_CREDITS");
  assert.equal(DEPIORO_BRAND.colors.violet, "#7657F6");
  assert.equal(DEPIORO_BRAND.colors.navy, "#10172D");
  assert.equal(DEPIORO_DARK_COLORS.background, "#0B1020");
  assert.equal(DEPIORO_RADII.card ?? DEPIORO_RADII.lg, 18);
});

test("evaluatePasswordStrength rejects weak/common passwords and scores strong ones", () => {
  assert.equal(evaluatePasswordStrength("short1").valid, false);
  assert.equal(evaluatePasswordStrength("password123").valid, false);
  assert.equal(evaluatePasswordStrength("onlyletters").valid, false);
  assert.equal(evaluatePasswordStrength("depioro2026").valid, true);
  const strong = evaluatePasswordStrength("Depioro@2026!");
  assert.equal(strong.valid, true);
  assert.equal(strong.level, "strong");
  assert.equal(strong.score, 4);
});

test("workspace RBAC enforces role hierarchy, permissions, and prevents privilege escalation", () => {
  assert.equal(hasMinimumWorkspaceRole("OWNER", "ADMIN"), true);
  assert.equal(hasMinimumWorkspaceRole("STAFF", "MANAGER"), false);
  assert.equal(hasWorkspacePermission("OWNER", "workspace.delete"), true);
  assert.equal(hasWorkspacePermission("ADMIN", "workspace.delete"), false);
  assert.equal(hasWorkspacePermission("ADMIN", "workspace.billing"), true);
  assert.equal(hasWorkspacePermission("MARKETER", "workspace.marketing.manage"), true);
  assert.equal(hasWorkspacePermission("MARKETER", "workspace.operations.write"), false);
  assert.equal(hasWorkspacePermission("STAFF", "workspace.operations.write"), true);
  assert.equal(hasWorkspacePermission("VIEWER", "workspace.operations.write"), false);
  assert.equal(canAssignWorkspaceRole("OWNER", "ADMIN"), true);
  assert.equal(canAssignWorkspaceRole("OWNER", "OWNER"), false);
  assert.equal(canAssignWorkspaceRole("ADMIN", "ADMIN"), false);
  assert.equal(canAssignWorkspaceRole("ADMIN", "MANAGER"), true);
  assert.equal(canAssignWorkspaceRole("MANAGER", "STAFF"), false);
});

test("workspace entitlements resolve plan defaults, per-workspace overrides, and quota bounds", () => {
  const free = resolveWorkspaceEntitlements("FREE");
  assert.equal(free.quotas.maxMembers, 2);
  assert.equal(free.features["workspace.audit_export"], false);
  assert.equal(isWorkspaceFeatureEnabled("FREE", "workspace.audit_export", { "workspace.audit_export": true }), true);
  assert.equal(isWorkspaceFeatureEnabled("BUSINESS", "workspace.priority_support"), true);
  assert.equal(isWorkspaceFeatureEnabled("BUSINESS", "workspace.priority_support", { "workspace.priority_support": false }), false);

  const q1 = evaluateQuota(2, 5);
  assert.equal(q1.remaining, 3);
  assert.equal(q1.percentUsed, 40);
  assert.equal(q1.exceeded, false);

  const q2 = evaluateQuota(5, 5);
  assert.equal(q2.remaining, 0);
  assert.equal(q2.percentUsed, 100);
  assert.equal(q2.exceeded, true);
});
