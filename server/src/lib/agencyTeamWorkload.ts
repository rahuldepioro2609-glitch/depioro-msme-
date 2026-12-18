/**
 * Phase 149 — Agency Team Workload & Client Assignment
 *
 * Zero-dependency domain engine for agency staffing & capacity planning:
 * - Per-member client capacity, weekly hours budget, specialty tags & active status
 * - Primary + backup account owner assignments per client workspace
 * - Deterministic utilization bands (UNDERUTILIZED, BALANCED, HIGH, OVERLOADED)
 * - Smart auto-rebalance recommendations for unassigned & overloaded accounts
 * - Cross-tenant assignment validation & OWASP formula-safe CSV export
 */

export const AGENCY_TEAM_WORKLOAD_RULE_TYPE = "AGENCY_TEAM_WORKLOAD";

export const TEAM_SPECIALTIES = [
  "ACCOUNT_MANAGER",
  "LOCAL_SEO",
  "CONTENT_SOCIAL",
  "REPUTATION",
  "ADS_GROWTH",
  "CLIENT_SUCCESS",
] as const;
export type TeamSpecialty = (typeof TEAM_SPECIALTIES)[number];

export const CLIENT_PRIORITIES = ["LOW", "STANDARD", "HIGH", "VIP"] as const;
export type ClientPriority = (typeof CLIENT_PRIORITIES)[number];

export type WorkloadStatus = "UNDERUTILIZED" | "BALANCED" | "HIGH" | "OVERLOADED";

export interface TeamMemberInput {
  userId: string;
  name: string;
  email: string;
  role: string;
}

export interface TeamClientInput {
  businessId: string;
  name: string;
  city: string | null;
  groupName: string;
  clientCode: string;
  tier: string;
  status: string;
  monthlyRetainerPaise: number;
}

export interface TeamMemberCapacity {
  userId: string;
  specialty: TeamSpecialty;
  maxClients: number;
  maxHoursPerWeek: number;
  isActive: boolean;
}

export interface ClientAssignment {
  businessId: string;
  assigneeUserId: string;
  backupUserId: string | null;
  priority: ClientPriority;
  estimatedHoursPerWeek: number;
  notes: string;
  assignedAt: string;
  assignedBy: string;
}

export interface RebalanceLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  movedCount: number;
  summary: string;
}

export interface AgencyTeamWorkloadState {
  defaultMaxClients: number;
  defaultMaxHoursPerWeek: number;
  capacities: Record<string, TeamMemberCapacity>;
  assignments: ClientAssignment[];
  rebalanceHistory: RebalanceLogEntry[];
  updatedAt: string;
}

export interface MemberWorkloadSnapshot {
  userId: string;
  name: string;
  email: string;
  role: string;
  specialty: TeamSpecialty;
  maxClients: number;
  maxHoursPerWeek: number;
  isActive: boolean;
  assignedClientsCount: number;
  backupClientsCount: number;
  estimatedHoursUsed: number;
  clientSlotPct: number;
  hoursPct: number;
  utilizationPct: number;
  availableSlots: number;
  status: WorkloadStatus;
  retainerManagedPaise: number;
  assignedClients: Array<{
    businessId: string;
    name: string;
    groupName: string;
    priority: ClientPriority;
    estimatedHoursPerWeek: number;
    monthlyRetainerPaise: number;
  }>;
}

export interface TeamWorkloadSummary {
  totalMembers: number;
  activeMembers: number;
  totalCapacitySlots: number;
  totalClients: number;
  assignedClientsCount: number;
  unassignedClientsCount: number;
  overloadedCount: number;
  underutilizedCount: number;
  avgUtilizationPct: number;
  totalRetainerManagedPaise: number;
}

export interface RebalanceSuggestion {
  businessId: string;
  businessName: string;
  reason: "UNASSIGNED" | "OVERLOAD_RELIEF";
  fromUserId: string | null;
  fromUserName: string | null;
  toUserId: string;
  toUserName: string;
  priority: ClientPriority;
  estimatedHoursPerWeek: number;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function clampHours(val: unknown, fallback = 3): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0.5, Math.min(40, Math.round(num * 2) / 2));
}

export function classifyUtilization(utilizationPct: number): WorkloadStatus {
  if (utilizationPct > 100) return "OVERLOADED";
  if (utilizationPct >= 80) return "HIGH";
  if (utilizationPct >= 40) return "BALANCED";
  return "UNDERUTILIZED";
}

export function normalizeTeamWorkloadState(raw: unknown): AgencyTeamWorkloadState {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const defaultMaxClients = clampInt(obj.defaultMaxClients, 1, 100, 8);
  const defaultMaxHoursPerWeek = clampInt(obj.defaultMaxHoursPerWeek, 5, 80, 40);

  const capacities: Record<string, TeamMemberCapacity> = {};
  if (obj.capacities && typeof obj.capacities === "object") {
    for (const [key, val] of Object.entries(obj.capacities as Record<string, unknown>)) {
      if (!val || typeof val !== "object") continue;
      const c = val as Record<string, unknown>;
      const specRaw = String(c.specialty ?? "ACCOUNT_MANAGER").toUpperCase();
      const specialty: TeamSpecialty = (TEAM_SPECIALTIES as readonly string[]).includes(specRaw)
        ? (specRaw as TeamSpecialty)
        : "ACCOUNT_MANAGER";
      capacities[key] = {
        userId: key,
        specialty,
        maxClients: clampInt(c.maxClients, 1, 100, defaultMaxClients),
        maxHoursPerWeek: clampInt(c.maxHoursPerWeek, 5, 80, defaultMaxHoursPerWeek),
        isActive: c.isActive !== false,
      };
    }
  }

  const rawAssignments = Array.isArray(obj.assignments) ? obj.assignments : [];
  const seenBiz = new Set<string>();
  const assignments: ClientAssignment[] = [];
  for (const item of rawAssignments) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    const businessId = String(a.businessId ?? "").trim();
    const assigneeUserId = String(a.assigneeUserId ?? "").trim();
    if (!businessId || !assigneeUserId || seenBiz.has(businessId)) continue;
    seenBiz.add(businessId);
    const prioRaw = String(a.priority ?? "STANDARD").toUpperCase();
    const priority: ClientPriority = (CLIENT_PRIORITIES as readonly string[]).includes(prioRaw)
      ? (prioRaw as ClientPriority)
      : "STANDARD";
    const backupRaw = typeof a.backupUserId === "string" ? a.backupUserId.trim() : "";
    assignments.push({
      businessId,
      assigneeUserId,
      backupUserId: backupRaw && backupRaw !== assigneeUserId ? backupRaw : null,
      priority,
      estimatedHoursPerWeek: clampHours(a.estimatedHoursPerWeek, 3),
      notes: String(a.notes ?? "").slice(0, 240),
      assignedAt: typeof a.assignedAt === "string" ? a.assignedAt : new Date().toISOString(),
      assignedBy: String(a.assignedBy ?? "Agency Admin").slice(0, 80),
    });
  }

  const rawHistory = Array.isArray(obj.rebalanceHistory) ? obj.rebalanceHistory : [];
  const rebalanceHistory: RebalanceLogEntry[] = rawHistory
    .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === "object"))
    .slice(0, 30)
    .map((h, idx) => ({
      id: String(h.id ?? `reb_${idx}`).slice(0, 48),
      timestamp: typeof h.timestamp === "string" ? h.timestamp : new Date().toISOString(),
      actorName: String(h.actorName ?? "Agency Admin").slice(0, 80),
      movedCount: clampInt(h.movedCount, 0, 500, 0),
      summary: String(h.summary ?? "").slice(0, 240),
    }));

  return {
    defaultMaxClients,
    defaultMaxHoursPerWeek,
    capacities,
    assignments,
    rebalanceHistory,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}

export function validateClientAssignment(
  input: {
    businessId: string;
    assigneeUserId: string;
    backupUserId?: string | null;
    estimatedHoursPerWeek?: number;
  },
  validMemberIds: Set<string>,
  accessibleBusinessIds: Set<string>,
): { valid: boolean; code?: "TENANT_FORBIDDEN" | "INVALID_INPUT"; reason?: string } {
  if (!accessibleBusinessIds.has(input.businessId)) {
    return {
      valid: false,
      code: "TENANT_FORBIDDEN",
      reason: "Target client workspace is not accessible by your agency account.",
    };
  }
  if (!validMemberIds.has(input.assigneeUserId)) {
    return {
      valid: false,
      code: "INVALID_INPUT",
      reason: "Selected primary assignee is not an active member of this agency workspace.",
    };
  }
  if (input.backupUserId && input.backupUserId === input.assigneeUserId) {
    return {
      valid: false,
      code: "INVALID_INPUT",
      reason: "Backup assignee must be different from the primary account manager.",
    };
  }
  if (input.backupUserId && !validMemberIds.has(input.backupUserId)) {
    return {
      valid: false,
      code: "INVALID_INPUT",
      reason: "Selected backup assignee is not a member of this agency workspace.",
    };
  }
  if (input.estimatedHoursPerWeek !== undefined && (input.estimatedHoursPerWeek < 0.5 || input.estimatedHoursPerWeek > 40)) {
    return {
      valid: false,
      code: "INVALID_INPUT",
      reason: "Estimated weekly hours must be between 0.5 and 40.",
    };
  }
  return { valid: true };
}

export function computeMemberWorkloads(
  members: TeamMemberInput[],
  clients: TeamClientInput[],
  state: AgencyTeamWorkloadState,
): {
  workloads: MemberWorkloadSnapshot[];
  summary: TeamWorkloadSummary;
  unassignedClients: TeamClientInput[];
} {
  const clientById = new Map(clients.map((c) => [c.businessId, c]));
  const assignmentByBiz = new Map<string, ClientAssignment>();
  const memberIds = new Set(members.map((m) => m.userId));

  for (const a of state.assignments) {
    if (clientById.has(a.businessId) && memberIds.has(a.assigneeUserId)) {
      assignmentByBiz.set(a.businessId, a);
    }
  }

  const unassignedClients = clients.filter((c) => !assignmentByBiz.has(c.businessId));

  const workloads: MemberWorkloadSnapshot[] = members.map((m) => {
    const cap = state.capacities[m.userId] ?? {
      userId: m.userId,
      specialty: "ACCOUNT_MANAGER" as TeamSpecialty,
      maxClients: state.defaultMaxClients,
      maxHoursPerWeek: state.defaultMaxHoursPerWeek,
      isActive: true,
    };

    const primaryAssigned: MemberWorkloadSnapshot["assignedClients"] = [];
    let backupClientsCount = 0;
    let estimatedHoursUsed = 0;
    let retainerManagedPaise = 0;

    for (const a of assignmentByBiz.values()) {
      const c = clientById.get(a.businessId);
      if (!c) continue;
      if (a.assigneeUserId === m.userId) {
        primaryAssigned.push({
          businessId: c.businessId,
          name: c.name,
          groupName: c.groupName,
          priority: a.priority,
          estimatedHoursPerWeek: a.estimatedHoursPerWeek,
          monthlyRetainerPaise: c.monthlyRetainerPaise,
        });
        estimatedHoursUsed += a.estimatedHoursPerWeek;
        retainerManagedPaise += c.monthlyRetainerPaise;
      } else if (a.backupUserId === m.userId) {
        backupClientsCount += 1;
      }
    }

    const assignedClientsCount = primaryAssigned.length;
    const clientSlotPct = cap.maxClients > 0 ? Math.round((assignedClientsCount / cap.maxClients) * 100) : 0;
    const hoursPct = cap.maxHoursPerWeek > 0 ? Math.round((estimatedHoursUsed / cap.maxHoursPerWeek) * 100) : 0;
    const utilizationPct = Math.max(clientSlotPct, hoursPct);
    const availableSlots = Math.max(0, cap.maxClients - assignedClientsCount);
    const status = classifyUtilization(utilizationPct);

    return {
      userId: m.userId,
      name: m.name,
      email: m.email,
      role: m.role,
      specialty: cap.specialty,
      maxClients: cap.maxClients,
      maxHoursPerWeek: cap.maxHoursPerWeek,
      isActive: cap.isActive,
      assignedClientsCount,
      backupClientsCount,
      estimatedHoursUsed: Math.round(estimatedHoursUsed * 10) / 10,
      clientSlotPct,
      hoursPct,
      utilizationPct,
      availableSlots,
      status,
      retainerManagedPaise,
      assignedClients: primaryAssigned,
    };
  });

  const activeWorkloads = workloads.filter((w) => w.isActive);
  const totalCapacitySlots = activeWorkloads.reduce((acc, w) => acc + w.maxClients, 0);
  const assignedClientsCount = assignmentByBiz.size;
  const overloadedCount = activeWorkloads.filter((w) => w.status === "OVERLOADED").length;
  const underutilizedCount = activeWorkloads.filter((w) => w.status === "UNDERUTILIZED").length;
  const avgUtilizationPct =
    activeWorkloads.length > 0
      ? Math.round(activeWorkloads.reduce((acc, w) => acc + w.utilizationPct, 0) / activeWorkloads.length)
      : 0;
  const totalRetainerManagedPaise = workloads.reduce((acc, w) => acc + w.retainerManagedPaise, 0);

  return {
    workloads,
    summary: {
      totalMembers: workloads.length,
      activeMembers: activeWorkloads.length,
      totalCapacitySlots,
      totalClients: clients.length,
      assignedClientsCount,
      unassignedClientsCount: unassignedClients.length,
      overloadedCount,
      underutilizedCount,
      avgUtilizationPct,
      totalRetainerManagedPaise,
    },
    unassignedClients,
  };
}

export function suggestClientRebalances(
  workloads: MemberWorkloadSnapshot[],
  unassignedClients: TeamClientInput[],
): RebalanceSuggestion[] {
  const active = workloads
    .filter((w) => w.isActive)
    .map((w) => ({
      ...w,
      simClients: w.assignedClientsCount,
      simHours: w.estimatedHoursUsed,
    }));

  if (active.length === 0) return [];

  const simUtil = (m: (typeof active)[number]) => {
    const slotPct = m.maxClients > 0 ? (m.simClients / m.maxClients) * 100 : 999;
    const hrPct = m.maxHoursPerWeek > 0 ? (m.simHours / m.maxHoursPerWeek) * 100 : 999;
    return Math.max(slotPct, hrPct);
  };

  const suggestions: RebalanceSuggestion[] = [];

  // 1. Assign unassigned clients to the lowest-utilization member with open slots
  for (const client of unassignedClients) {
    const candidates = active
      .filter((m) => m.simClients < m.maxClients)
      .sort((a, b) => simUtil(a) - simUtil(b) || a.simClients - b.simClients);
    const target = candidates[0];
    if (!target) break;
    const estHours = client.tier === "ENTERPRISE" ? 6 : client.tier === "GROWTH" ? 4 : 3;
    suggestions.push({
      businessId: client.businessId,
      businessName: client.name,
      reason: "UNASSIGNED",
      fromUserId: null,
      fromUserName: null,
      toUserId: target.userId,
      toUserName: target.name,
      priority: client.tier === "ENTERPRISE" ? "VIP" : client.tier === "GROWTH" ? "HIGH" : "STANDARD",
      estimatedHoursPerWeek: estHours,
    });
    target.simClients += 1;
    target.simHours += estHours;
  }

  // 2. Relieve overloaded members by moving non-VIP clients to members under 80% utilization
  for (const overloaded of active) {
    if (simUtil(overloaded) <= 100) continue;
    const movable = overloaded.assignedClients
      .filter((c) => c.priority !== "VIP")
      .sort((a, b) => a.estimatedHoursPerWeek - b.estimatedHoursPerWeek);

    for (const client of movable) {
      if (simUtil(overloaded) <= 100) break;
      const recipient = active
        .filter((m) => m.userId !== overloaded.userId && m.simClients < m.maxClients && simUtil(m) < 80)
        .sort((a, b) => simUtil(a) - simUtil(b))[0];
      if (!recipient) break;

      suggestions.push({
        businessId: client.businessId,
        businessName: client.name,
        reason: "OVERLOAD_RELIEF",
        fromUserId: overloaded.userId,
        fromUserName: overloaded.name,
        toUserId: recipient.userId,
        toUserName: recipient.name,
        priority: client.priority,
        estimatedHoursPerWeek: client.estimatedHoursPerWeek,
      });
      overloaded.simClients -= 1;
      overloaded.simHours = Math.max(0, overloaded.simHours - client.estimatedHoursPerWeek);
      recipient.simClients += 1;
      recipient.simHours += client.estimatedHoursPerWeek;
    }
  }

  return suggestions;
}

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatTeamWorkloadCsv(
  workloads: MemberWorkloadSnapshot[],
  clients: TeamClientInput[],
  assignments: ClientAssignment[],
): string {
  const memberById = new Map(workloads.map((w) => [w.userId, w]));
  const assignByBiz = new Map(assignments.map((a) => [a.businessId, a]));

  const header = [
    "client_id",
    "client_name",
    "group",
    "tier",
    "monthly_retainer_inr",
    "primary_assignee",
    "assignee_role",
    "assignee_utilization_pct",
    "assignee_status",
    "backup_assignee",
    "priority",
    "est_hours_per_week",
  ];
  const lines = [header.join(",")];

  for (const c of clients) {
    const a = assignByBiz.get(c.businessId);
    const primary = a ? memberById.get(a.assigneeUserId) : undefined;
    const backup = a?.backupUserId ? memberById.get(a.backupUserId) : undefined;
    lines.push(
      [
        c.businessId,
        c.name,
        c.groupName,
        c.tier,
        Math.round(c.monthlyRetainerPaise / 100),
        primary?.name ?? "UNASSIGNED",
        primary?.specialty ?? "",
        primary?.utilizationPct ?? 0,
        primary?.status ?? "UNASSIGNED",
        backup?.name ?? "",
        a?.priority ?? "STANDARD",
        a?.estimatedHoursPerWeek ?? 0,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
