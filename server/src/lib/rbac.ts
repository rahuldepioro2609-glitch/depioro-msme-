import type { NextFunction, Request, Response } from "express";
import {
  ERROR_CODES,
  hasMinimumWorkspaceRole,
  hasWorkspacePermission,
  type WorkspacePermission,
  type WorkspaceRole,
} from "@depioro/shared";
import { HttpError } from "./http.js";

/**
 * Resolves the effective workspace role for the active request.
 * Backward-compatible fallback: if a user owns req.business directly (legacy rows before backfill),
 * they are always treated as OWNER.
 */
export function resolveRequestWorkspaceRole(req: Request): WorkspaceRole | null {
  if (req.workspaceRole) return req.workspaceRole;
  if (req.business && req.userId && req.business.ownerId === req.userId) return "OWNER";
  return null;
}

/** Requires at least the given workspace role on the active business. */
export function requireWorkspaceRole(minRole: WorkspaceRole) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.business) {
      throw new HttpError(409, "Please set up your business first", ERROR_CODES.CONFLICT);
    }
    const role = resolveRequestWorkspaceRole(req);
    if (!hasMinimumWorkspaceRole(role, minRole)) {
      throw new HttpError(
        403,
        `This action requires at least ${minRole} access in this workspace.`,
        ERROR_CODES.FORBIDDEN,
      );
    }
    next();
  };
}

/** Requires a specific granular workspace permission on the active business. */
export function requireWorkspacePermission(permission: WorkspacePermission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.business) {
      throw new HttpError(409, "Please set up your business first", ERROR_CODES.CONFLICT);
    }
    const role = resolveRequestWorkspaceRole(req);
    if (!hasWorkspacePermission(role, permission)) {
      throw new HttpError(
        403,
        `Your workspace role (${role ?? "NONE"}) does not have permission for ${permission}.`,
        ERROR_CODES.FORBIDDEN,
      );
    }
    next();
  };
}
