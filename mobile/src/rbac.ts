import type { Business } from "./types";

export type WorkspaceRole = NonNullable<Business["workspaceRole"]>;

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

export const WORKSPACE_ROLE_META: Record<
  WorkspaceRole,
  { label: string; color: string; bg: string }
> = {
  OWNER: { label: "Owner", color: "#c4b5fd", bg: "#7657F633" },
  ADMIN: { label: "Admin", color: "#6ee7b7", bg: "#10b98133" },
  MANAGER: { label: "Manager", color: "#7dd3fc", bg: "#0ea5e933" },
  MARKETER: { label: "Marketer", color: "#d8b4fe", bg: "#a855f733" },
  STAFF: { label: "Staff", color: "#fcd34d", bg: "#f59e0b33" },
  VIEWER: { label: "Read-only", color: "#cbd5e1", bg: "#ffffff22" },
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

export function resolveWorkspaceRole(role?: WorkspaceRole | null): WorkspaceRole {
  return role && role in ROLE_PERMISSION_MAP ? role : "OWNER";
}

export function hasWorkspacePermission(
  role: WorkspaceRole | null | undefined,
  permission: WorkspacePermission,
): boolean {
  const resolved = resolveWorkspaceRole(role);
  return ROLE_PERMISSION_MAP[resolved].includes(permission);
}
