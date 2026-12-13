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
  {
    label: string;
    shortLabel: string;
    summary: string;
    badgeClass: string;
    darkBadgeClass: string;
  }
> = {
  OWNER: {
    label: "Owner",
    shortLabel: "Owner",
    summary: "Full control including billing, team ownership, and workspace deletion.",
    badgeClass: "border-brand-200 bg-brand-50 text-brand-700",
    darkBadgeClass: "bg-brand-500/25 text-brand-200 border-brand-400/30",
  },
  ADMIN: {
    label: "Admin",
    shortLabel: "Admin",
    summary: "Manage business settings, billing, team members, marketing, and operations.",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
    darkBadgeClass: "bg-emerald-500/20 text-emerald-200 border-emerald-400/30",
  },
  MANAGER: {
    label: "Manager",
    shortLabel: "Manager",
    summary: "Manage marketing campaigns, reviews, AI posts, customers, orders, and view team.",
    badgeClass: "border-sky-200 bg-sky-50 text-sky-700",
    darkBadgeClass: "bg-sky-500/20 text-sky-200 border-sky-400/30",
  },
  MARKETER: {
    label: "Marketer",
    shortLabel: "Marketer",
    summary: "Create AI posts, campaigns, review replies, and manage online store marketing.",
    badgeClass: "border-violet-200 bg-violet-50 text-violet-700",
    darkBadgeClass: "bg-violet-500/20 text-violet-200 border-violet-400/30",
  },
  STAFF: {
    label: "Staff",
    shortLabel: "Staff",
    summary: "Handle daily customers, khata entries, invoices, and incoming store orders.",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    darkBadgeClass: "bg-amber-500/20 text-amber-200 border-amber-400/30",
  },
  VIEWER: {
    label: "Viewer",
    shortLabel: "Read-only",
    summary: "Read-only access to dashboards, reports, and workspace activity.",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-600",
    darkBadgeClass: "bg-white/15 text-white/80 border-white/20",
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

export function hasMinimumWorkspaceRole(
  role: WorkspaceRole | null | undefined,
  minRole: WorkspaceRole,
): boolean {
  const resolved = resolveWorkspaceRole(role);
  return WORKSPACE_ROLE_RANK[resolved] >= WORKSPACE_ROLE_RANK[minRole];
}
