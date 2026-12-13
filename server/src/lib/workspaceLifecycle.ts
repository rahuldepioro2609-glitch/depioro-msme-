/**
 * Pure domain guardrails for workspace lifecycle operations:
 * - Ownership transfer (OWNER -> existing member, demoting previous owner to ADMIN)
 * - Leave workspace (non-owner self-removal)
 * - Soft-delete / archive with 30-day recovery window & name-match confirmation
 */

export const ARCHIVE_RETENTION_DAYS = 30;
export const ARCHIVE_RETENTION_MS = ARCHIVE_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export type LifecycleCheckResult =
  | { ok: true }
  | { ok: false; status: number; code: string; message: string };

export function normalizeConfirmationName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function validateConfirmationName(expectedName: string, providedName: string): boolean {
  const expected = normalizeConfirmationName(expectedName);
  const provided = normalizeConfirmationName(providedName);
  return Boolean(expected) && expected === provided;
}

export function computeRecoveryDeadline(archivedAt: Date): Date {
  return new Date(archivedAt.getTime() + ARCHIVE_RETENTION_MS);
}

export function computeRecoveryDaysRemaining(archivedAt: Date, nowMs = Date.now()): number {
  const remainingMs = computeRecoveryDeadline(archivedAt).getTime() - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
}

export function evaluateOwnershipTransfer(input: {
  currentOwnerId: string;
  actorUserId: string;
  targetUserId: string;
  targetMemberExists: boolean;
  workspaceArchived: boolean;
  workspaceName: string;
  confirmName: string;
}): LifecycleCheckResult {
  if (input.workspaceArchived) {
    return {
      ok: false,
      status: 400,
      code: "WORKSPACE_ARCHIVED",
      message: "Restore this workspace before transferring ownership.",
    };
  }
  if (input.actorUserId !== input.currentOwnerId) {
    return {
      ok: false,
      status: 403,
      code: "OWNER_REQUIRED",
      message: "Only the current workspace owner can transfer ownership.",
    };
  }
  if (input.targetUserId === input.currentOwnerId) {
    return {
      ok: false,
      status: 400,
      code: "ALREADY_OWNER",
      message: "You are already the owner of this workspace.",
    };
  }
  if (!input.targetMemberExists) {
    return {
      ok: false,
      status: 404,
      code: "TARGET_NOT_MEMBER",
      message: "The new owner must already be an active member of this workspace.",
    };
  }
  if (!validateConfirmationName(input.workspaceName, input.confirmName)) {
    return {
      ok: false,
      status: 400,
      code: "CONFIRMATION_MISMATCH",
      message: `Type "${input.workspaceName}" to confirm ownership transfer.`,
    };
  }
  return { ok: true };
}

export function evaluateLeaveWorkspace(input: {
  ownerId: string;
  actorUserId: string;
}): LifecycleCheckResult {
  if (input.actorUserId === input.ownerId) {
    return {
      ok: false,
      status: 400,
      code: "OWNER_CANNOT_LEAVE",
      message: "Workspace owners cannot leave directly. Transfer ownership to a team member or archive the workspace instead.",
    };
  }
  return { ok: true };
}

export function evaluateArchiveWorkspace(input: {
  ownerId: string;
  actorUserId: string;
  alreadyArchived: boolean;
  workspaceName: string;
  confirmName: string;
}): LifecycleCheckResult {
  if (input.actorUserId !== input.ownerId) {
    return {
      ok: false,
      status: 403,
      code: "OWNER_REQUIRED",
      message: "Only the workspace owner can archive this workspace.",
    };
  }
  if (input.alreadyArchived) {
    return {
      ok: false,
      status: 409,
      code: "ALREADY_ARCHIVED",
      message: "This workspace is already archived.",
    };
  }
  if (!validateConfirmationName(input.workspaceName, input.confirmName)) {
    return {
      ok: false,
      status: 400,
      code: "CONFIRMATION_MISMATCH",
      message: `Type "${input.workspaceName}" to confirm archiving this workspace.`,
    };
  }
  return { ok: true };
}

export function evaluateRestoreWorkspace(input: {
  ownerId: string;
  actorUserId: string;
  archivedAt: Date | null;
  nowMs?: number;
}): (LifecycleCheckResult & { daysRemaining?: number }) {
  if (input.actorUserId !== input.ownerId) {
    return {
      ok: false,
      status: 403,
      code: "OWNER_REQUIRED",
      message: "Only the workspace owner can restore an archived workspace.",
    };
  }
  if (!input.archivedAt) {
    return {
      ok: false,
      status: 409,
      code: "NOT_ARCHIVED",
      message: "This workspace is already active.",
    };
  }
  const daysRemaining = computeRecoveryDaysRemaining(input.archivedAt, input.nowMs);
  if (daysRemaining <= 0) {
    return {
      ok: false,
      status: 410,
      code: "RECOVERY_WINDOW_EXPIRED",
      message: `The ${ARCHIVE_RETENTION_DAYS}-day recovery window for this workspace has expired.`,
    };
  }
  return { ok: true, daysRemaining };
}
