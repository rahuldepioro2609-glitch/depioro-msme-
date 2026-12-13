import type { WorkspaceRole } from "./enums.js";

export const WORKSPACE_PERMISSIONS = [
  "workspace.view",
  "workspace.edit",
  "workspace.billing",
  "workspace.team.view",
  "workspace.team.manage",
  "workspace.marketing.manage",
  "workspace.operations.write",
  "workspace.delete",
] as const;

export type WorkspacePermission = (typeof WORKSPACE_PERMISSIONS)[number];

export const WORKSPACE_ROLE_RANK: Record<WorkspaceRole, number> = {
  OWNER: 6,
  ADMIN: 5,
  MANAGER: 4,
  MARKETER: 3,
  STAFF: 2,
  VIEWER: 1,
};

export const WORKSPACE_ROLE_META: Record<
  WorkspaceRole,
  { label: string; summary: string }
> = {
  OWNER: {
    label: "Owner",
    summary: "Full control including billing, team ownership, and workspace deletion.",
  },
  ADMIN: {
    label: "Admin",
    summary: "Manage business settings, billing, team members, marketing, and operations.",
  },
  MANAGER: {
    label: "Manager",
    summary: "Manage marketing campaigns, reviews, AI posts, customers, orders, and view team.",
  },
  MARKETER: {
    label: "Marketer",
    summary: "Create AI posts, campaigns, review replies, and manage online store marketing.",
  },
  STAFF: {
    label: "Staff",
    summary: "Handle daily customers, khata entries, invoices, and incoming store orders.",
  },
  VIEWER: {
    label: "Viewer",
    summary: "Read-only access to dashboards, reports, and workspace activity.",
  },
};

const ROLE_PERMISSION_MAP: Record<WorkspaceRole, readonly WorkspacePermission[]> = {
  OWNER: WORKSPACE_PERMISSIONS,
  ADMIN: [
    "workspace.view",
    "workspace.edit",
    "workspace.billing",
    "workspace.team.view",
    "workspace.team.manage",
    "workspace.marketing.manage",
    "workspace.operations.write",
  ],
  MANAGER: [
    "workspace.view",
    "workspace.team.view",
    "workspace.marketing.manage",
    "workspace.operations.write",
  ],
  MARKETER: [
    "workspace.view",
    "workspace.marketing.manage",
  ],
  STAFF: [
    "workspace.view",
    "workspace.operations.write",
  ],
  VIEWER: ["workspace.view"],
};

export function getWorkspacePermissions(role: WorkspaceRole): WorkspacePermission[] {
  return [...ROLE_PERMISSION_MAP[role]];
}

export function hasMinimumWorkspaceRole(
  role: WorkspaceRole | null | undefined,
  minRole: WorkspaceRole,
): boolean {
  if (!role) return false;
  return WORKSPACE_ROLE_RANK[role] >= WORKSPACE_ROLE_RANK[minRole];
}

export function hasWorkspacePermission(
  role: WorkspaceRole | null | undefined,
  permission: WorkspacePermission,
): boolean {
  if (!role) return false;
  return ROLE_PERMISSION_MAP[role].includes(permission);
}

/**
 * Prevents privilege escalation:
 * - Only OWNER can assign or modify ADMIN roles.
 * - Nobody can assign OWNER via standard role updates (ownership transfer is a separate flow).
 * - ADMIN can assign MANAGER, MARKETER, STAFF, VIEWER.
 */
export function canAssignWorkspaceRole(
  actorRole: WorkspaceRole | null | undefined,
  targetRole: WorkspaceRole,
): boolean {
  if (!actorRole) return false;
  if (targetRole === "OWNER") return false;
  if (actorRole === "OWNER") return true;
  if (actorRole === "ADMIN") {
    return WORKSPACE_ROLE_RANK[targetRole] < WORKSPACE_ROLE_RANK.ADMIN;
  }
  return false;
}
