import test from "node:test";
import assert from "node:assert/strict";
import {
  ARCHIVE_RETENTION_DAYS,
  computeRecoveryDaysRemaining,
  evaluateArchiveWorkspace,
  evaluateLeaveWorkspace,
  evaluateOwnershipTransfer,
  evaluateRestoreWorkspace,
  validateConfirmationName,
} from "./workspaceLifecycle.js";

test("validateConfirmationName normalizes case and internal whitespace", () => {
  assert.equal(validateConfirmationName("Sharma Sweets", "  sharma   sweets "), true);
  assert.equal(validateConfirmationName("Sharma Sweets", "Sharma Store"), false);
  assert.equal(validateConfirmationName("Sharma Sweets", ""), false);
});

test("evaluateOwnershipTransfer enforces owner, active member, non-archived, and confirmation rules", () => {
  const notOwner = evaluateOwnershipTransfer({
    currentOwnerId: "u_owner",
    actorUserId: "u_admin",
    targetUserId: "u_staff",
    targetMemberExists: true,
    workspaceArchived: false,
    workspaceName: "Demo Mart",
    confirmName: "Demo Mart",
  });
  assert.equal(notOwner.ok, false);
  assert.equal(notOwner.code, "OWNER_REQUIRED");

  const selfTransfer = evaluateOwnershipTransfer({
    currentOwnerId: "u_owner",
    actorUserId: "u_owner",
    targetUserId: "u_owner",
    targetMemberExists: true,
    workspaceArchived: false,
    workspaceName: "Demo Mart",
    confirmName: "Demo Mart",
  });
  assert.equal(selfTransfer.ok, false);
  assert.equal(selfTransfer.code, "ALREADY_OWNER");

  const missingMember = evaluateOwnershipTransfer({
    currentOwnerId: "u_owner",
    actorUserId: "u_owner",
    targetUserId: "u_stranger",
    targetMemberExists: false,
    workspaceArchived: false,
    workspaceName: "Demo Mart",
    confirmName: "Demo Mart",
  });
  assert.equal(missingMember.ok, false);
  assert.equal(missingMember.code, "TARGET_NOT_MEMBER");

  const badConfirm = evaluateOwnershipTransfer({
    currentOwnerId: "u_owner",
    actorUserId: "u_owner",
    targetUserId: "u_admin",
    targetMemberExists: true,
    workspaceArchived: false,
    workspaceName: "Demo Mart",
    confirmName: "Wrong Name",
  });
  assert.equal(badConfirm.ok, false);
  assert.equal(badConfirm.code, "CONFIRMATION_MISMATCH");

  const ok = evaluateOwnershipTransfer({
    currentOwnerId: "u_owner",
    actorUserId: "u_owner",
    targetUserId: "u_admin",
    targetMemberExists: true,
    workspaceArchived: false,
    workspaceName: "Demo Mart",
    confirmName: "demo mart",
  });
  assert.equal(ok.ok, true);
});

test("evaluateLeaveWorkspace blocks owner and permits non-owner members", () => {
  const ownerLeave = evaluateLeaveWorkspace({ ownerId: "u_owner", actorUserId: "u_owner" });
  assert.equal(ownerLeave.ok, false);
  assert.equal(ownerLeave.code, "OWNER_CANNOT_LEAVE");

  const memberLeave = evaluateLeaveWorkspace({ ownerId: "u_owner", actorUserId: "u_staff" });
  assert.equal(memberLeave.ok, true);
});

test("evaluateArchiveWorkspace and evaluateRestoreWorkspace enforce 30-day recovery window", () => {
  const nonOwnerArchive = evaluateArchiveWorkspace({
    ownerId: "u_owner",
    actorUserId: "u_admin",
    alreadyArchived: false,
    workspaceName: "Cafe Alpha",
    confirmName: "Cafe Alpha",
  });
  assert.equal(nonOwnerArchive.ok, false);
  assert.equal(nonOwnerArchive.code, "OWNER_REQUIRED");

  const validArchive = evaluateArchiveWorkspace({
    ownerId: "u_owner",
    actorUserId: "u_owner",
    alreadyArchived: false,
    workspaceName: "Cafe Alpha",
    confirmName: "Cafe Alpha",
  });
  assert.equal(validArchive.ok, true);

  const archivedAt = new Date("2026-12-01T00:00:00.000Z");
  const tenDaysLater = new Date("2026-12-11T00:00:00.000Z").getTime();
  assert.equal(computeRecoveryDaysRemaining(archivedAt, tenDaysLater), ARCHIVE_RETENTION_DAYS - 10);

  const validRestore = evaluateRestoreWorkspace({
    ownerId: "u_owner",
    actorUserId: "u_owner",
    archivedAt,
    nowMs: tenDaysLater,
  });
  assert.equal(validRestore.ok, true);
  assert.equal(validRestore.daysRemaining, 20);

  const expiredMs = new Date("2027-01-05T00:00:00.000Z").getTime();
  const expiredRestore = evaluateRestoreWorkspace({
    ownerId: "u_owner",
    actorUserId: "u_owner",
    archivedAt,
    nowMs: expiredMs,
  });
  assert.equal(expiredRestore.ok, false);
  assert.equal(expiredRestore.code, "RECOVERY_WINDOW_EXPIRED");
});
