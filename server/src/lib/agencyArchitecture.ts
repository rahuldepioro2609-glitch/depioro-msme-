/**
 * Phase 141 — Agency Account Architecture (Multi-Client & Multi-Branch Workspaces)
 */

import crypto from "node:crypto";

export const AGENCY_ACCOUNT_RULE_TYPE = "AGENCY_ACCOUNT_PROFILE";

export const AGENCY_MODES = ["AGENCY", "MULTI_BRANCH", "FRANCHISE"] as const;
export type AgencyMode = (typeof AGENCY_MODES)[number];

export const CLIENT_ACCOUNT_STATUSES = ["ACTIVE", "ONBOARDING", "PAUSED", "AT_RISK"] as const;
export type ClientAccountStatus = (typeof CLIENT_ACCOUNT_STATUSES)[number];

export const CLIENT_ACCOUNT_TIERS = ["STANDARD", "GROWTH", "ENTERPRISE", "FLAGSHIP"] as const;
export type ClientAccountTier = (typeof CLIENT_ACCOUNT_TIERS)[number];

export interface AgencyProfile {
  agencyName: string;
  mode: AgencyMode;
  tagline: string;
  supportEmail: string;
  supportPhone: string;
  defaultTimezone: string;
  maxClients: number;
  autoEnrollOwnedBusinesses: boolean;
  updatedAt: string;
}

export interface AgencyClientBinding {
  businessId: string;
  clientCode: string;
  groupName: string;
  tier: ClientAccountTier;
  status: ClientAccountStatus;
  monthlyRetainerPaise: number;
  accountManagerName: string;
  notes: string;
  enrolledAt: string;
}

export interface AgencyGovernanceEvent {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
  businessId: string | null;
}

export interface AgencyState {
  enabled: boolean;
  profile: AgencyProfile;
  groups: string[];
  bindings: AgencyClientBinding[];
  events: AgencyGovernanceEvent[];
}

export interface AccessibleWorkspaceInput {
  id: string;
  name: string;
  category: string | null;
  city: string | null;
  phone: string;
  storeSlug: string;
  branchCode: string | null;
  branchLabel: string | null;
  aiCredits: number;
  gbpConnected: boolean;
  planCode: string;
  role: string;
  isOwner: boolean;
  createdAt: Date | string;
}

export interface EnrichedAgencyClient {
  businessId: string;
  name: string;
  category: string | null;
  city: string | null;
  phone: string;
  storeSlug: string;
  branchCode: string | null;
  branchLabel: string | null;
  aiCredits: number;
  gbpConnected: boolean;
  planCode: string;
  role: string;
  isOwner: boolean;
  isActiveWorkspace: boolean;
  enrolled: boolean;
  binding: AgencyClientBinding;
}

export interface AgencyPortfolioSnapshot {
  agencyName: string;
  mode: AgencyMode;
  enabled: boolean;
  maxClients: number;
  kpis: {
    totalAccessibleWorkspaces: number;
    enrolledClients: number;
    activeClients: number;
    onboardingClients: number;
    pausedClients: number;
    atRiskClients: number;
    gbpConnectedCount: number;
    totalAiCredits: number;
    totalMonthlyRetainerPaise: number;
    capacityUsedPct: number;
  };
  groups: Array<{
    name: string;
    count: number;
    retainerPaise: number;
    aiCredits: number;
  }>;
  clients: EnrichedAgencyClient[];
}

export function generateClientCode(name: string, businessId: string, mode: AgencyMode = "AGENCY"): string {
  const prefix = mode === "MULTI_BRANCH" ? "BRN" : mode === "FRANCHISE" ? "FRN" : "CLI";
  const slug = name
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4)
    .padEnd(3, "X");
  const hash = crypto.createHash("sha256").update(`${businessId}:${name}`).digest("hex").slice(0, 4).toUpperCase();
  return `${prefix}-${slug}-${hash}`;
}

export function normalizeAgencyState(
  raw: unknown,
  fallback: { businessName: string; email?: string | null; phone?: string | null },
): AgencyState {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawProfile = obj.profile && typeof obj.profile === "object" ? (obj.profile as Record<string, unknown>) : {};

  const modeRaw = String(rawProfile.mode ?? "AGENCY").toUpperCase();
  const mode: AgencyMode = (AGENCY_MODES as readonly string[]).includes(modeRaw)
    ? (modeRaw as AgencyMode)
    : "AGENCY";

  const maxClientsRaw = Number(rawProfile.maxClients ?? 25);
  const maxClients = Number.isFinite(maxClientsRaw) ? Math.max(1, Math.min(500, Math.round(maxClientsRaw))) : 25;

  const profile: AgencyProfile = {
    agencyName: String(rawProfile.agencyName ?? `${fallback.businessName} Group`).trim().slice(0, 120) || `${fallback.businessName} Group`,
    mode,
    tagline: String(rawProfile.tagline ?? "Multi-Client Local Growth Command Center").trim().slice(0, 160),
    supportEmail: String(rawProfile.supportEmail ?? fallback.email ?? "").trim().slice(0, 120),
    supportPhone: String(rawProfile.supportPhone ?? fallback.phone ?? "").trim().slice(0, 32),
    defaultTimezone: String(rawProfile.defaultTimezone ?? "Asia/Kolkata").trim().slice(0, 64) || "Asia/Kolkata",
    maxClients,
    autoEnrollOwnedBusinesses: rawProfile.autoEnrollOwnedBusinesses !== false,
    updatedAt: typeof rawProfile.updatedAt === "string" ? rawProfile.updatedAt : new Date().toISOString(),
  };

  const rawGroups = Array.isArray(obj.groups) ? obj.groups : ["Headquarters", "Retail", "Services"];
  const groups = Array.from(
    new Set(
      rawGroups
        .map((g) => String(g ?? "").trim().slice(0, 48))
        .filter((g) => g.length > 0),
    ),
  ).slice(0, 20);
  if (groups.length === 0) groups.push("Headquarters");

  const rawBindings = Array.isArray(obj.bindings) ? obj.bindings : [];
  const seenBiz = new Set<string>();
  const bindings: AgencyClientBinding[] = [];
  for (const item of rawBindings) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const businessId = String(r.businessId ?? "").trim();
    if (!businessId || seenBiz.has(businessId)) continue;
    seenBiz.add(businessId);
    const tierRaw = String(r.tier ?? "STANDARD").toUpperCase();
    const tier: ClientAccountTier = (CLIENT_ACCOUNT_TIERS as readonly string[]).includes(tierRaw)
      ? (tierRaw as ClientAccountTier)
      : "STANDARD";
    const statusRaw = String(r.status ?? "ACTIVE").toUpperCase();
    const status: ClientAccountStatus = (CLIENT_ACCOUNT_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as ClientAccountStatus)
      : "ACTIVE";
    const retainerRaw = Number(r.monthlyRetainerPaise ?? 0);
    const monthlyRetainerPaise = Number.isFinite(retainerRaw) ? Math.max(0, Math.min(100_000_000, Math.round(retainerRaw))) : 0;

    bindings.push({
      businessId,
      clientCode: String(r.clientCode ?? generateClientCode("CLIENT", businessId, mode)).trim().slice(0, 24),
      groupName: String(r.groupName ?? groups[0]).trim().slice(0, 48) || groups[0],
      tier,
      status,
      monthlyRetainerPaise,
      accountManagerName: String(r.accountManagerName ?? "").trim().slice(0, 80),
      notes: String(r.notes ?? "").trim().slice(0, 240),
      enrolledAt: typeof r.enrolledAt === "string" ? r.enrolledAt : new Date().toISOString(),
    });
  }

  const rawEvents = Array.isArray(obj.events) ? obj.events : [];
  const events: AgencyGovernanceEvent[] = rawEvents
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
    .slice(0, 50)
    .map((e, idx) => ({
      id: String(e.id ?? `ag_evt_${idx}`),
      timestamp: typeof e.timestamp === "string" ? e.timestamp : new Date().toISOString(),
      action: String(e.action ?? "AGENCY_UPDATED").slice(0, 64),
      detail: String(e.detail ?? "").slice(0, 240),
      businessId: typeof e.businessId === "string" ? e.businessId : null,
    }));

  return {
    enabled: obj.enabled !== false,
    profile,
    groups,
    bindings,
    events,
  };
}

export function evaluateClientEnrollmentGuard(input: {
  state: AgencyState;
  businessId: string;
  accessibleBusinessIds: Set<string>;
}): { allowed: boolean; code: "OK" | "TENANT_FORBIDDEN" | "CAPACITY_REACHED"; reason: string } {
  if (!input.accessibleBusinessIds.has(input.businessId)) {
    return {
      allowed: false,
      code: "TENANT_FORBIDDEN",
      reason: "Workspace does not belong to your accessible accounts and cannot be enrolled.",
    };
  }
  const alreadyEnrolled = input.state.bindings.some((b) => b.businessId === input.businessId);
  if (!alreadyEnrolled && input.state.bindings.length >= input.state.profile.maxClients) {
    return {
      allowed: false,
      code: "CAPACITY_REACHED",
      reason: `Agency client limit (${input.state.profile.maxClients}) reached. Increase maxClients or remove an inactive client first.`,
    };
  }
  return { allowed: true, code: "OK", reason: "Eligible for enrollment." };
}

export function buildAgencyPortfolioSnapshot(input: {
  state: AgencyState;
  accessibleBusinesses: AccessibleWorkspaceInput[];
  activeBusinessId: string;
}): AgencyPortfolioSnapshot {
  const bindingMap = new Map(input.state.bindings.map((b) => [b.businessId, b]));
  const defaultGroup = input.state.groups[0] ?? "Headquarters";

  const clients: EnrichedAgencyClient[] = input.accessibleBusinesses.map((w) => {
    const existing = bindingMap.get(w.id);
    const enrolled = Boolean(existing) || (input.state.profile.autoEnrollOwnedBusinesses && w.isOwner);
    const binding: AgencyClientBinding = existing ?? {
      businessId: w.id,
      clientCode: w.branchCode || generateClientCode(w.name, w.id, input.state.profile.mode),
      groupName: w.branchLabel || defaultGroup,
      tier: "STANDARD",
      status: "ACTIVE",
      monthlyRetainerPaise: 0,
      accountManagerName: "",
      notes: "",
      enrolledAt: typeof w.createdAt === "string" ? w.createdAt : w.createdAt.toISOString(),
    };

    return {
      businessId: w.id,
      name: w.name,
      category: w.category,
      city: w.city,
      phone: w.phone,
      storeSlug: w.storeSlug,
      branchCode: w.branchCode,
      branchLabel: w.branchLabel,
      aiCredits: w.aiCredits,
      gbpConnected: w.gbpConnected,
      planCode: w.planCode,
      role: w.role,
      isOwner: w.isOwner,
      isActiveWorkspace: w.id === input.activeBusinessId,
      enrolled,
      binding,
    };
  });

  const enrolledList = clients.filter((c) => c.enrolled);
  const groupAgg = new Map<string, { name: string; count: number; retainerPaise: number; aiCredits: number }>();
  for (const g of input.state.groups) {
    groupAgg.set(g, { name: g, count: 0, retainerPaise: 0, aiCredits: 0 });
  }
  for (const c of enrolledList) {
    const cur = groupAgg.get(c.binding.groupName) ?? {
      name: c.binding.groupName,
      count: 0,
      retainerPaise: 0,
      aiCredits: 0,
    };
    cur.count += 1;
    cur.retainerPaise += c.binding.monthlyRetainerPaise;
    cur.aiCredits += c.aiCredits;
    groupAgg.set(c.binding.groupName, cur);
  }

  const capacityUsedPct =
    input.state.profile.maxClients > 0
      ? Math.min(100, Math.round((enrolledList.length / input.state.profile.maxClients) * 100))
      : 0;

  return {
    agencyName: input.state.profile.agencyName,
    mode: input.state.profile.mode,
    enabled: input.state.enabled,
    maxClients: input.state.profile.maxClients,
    kpis: {
      totalAccessibleWorkspaces: clients.length,
      enrolledClients: enrolledList.length,
      activeClients: enrolledList.filter((c) => c.binding.status === "ACTIVE").length,
      onboardingClients: enrolledList.filter((c) => c.binding.status === "ONBOARDING").length,
      pausedClients: enrolledList.filter((c) => c.binding.status === "PAUSED").length,
      atRiskClients: enrolledList.filter((c) => c.binding.status === "AT_RISK").length,
      gbpConnectedCount: enrolledList.filter((c) => c.gbpConnected).length,
      totalAiCredits: enrolledList.reduce((acc, c) => acc + c.aiCredits, 0),
      totalMonthlyRetainerPaise: enrolledList.reduce((acc, c) => acc + c.binding.monthlyRetainerPaise, 0),
      capacityUsedPct,
    },
    groups: Array.from(groupAgg.values()),
    clients,
  };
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

export function formatAgencyClientsCsv(clients: EnrichedAgencyClient[]): string {
  const header = [
    "client_code",
    "workspace_name",
    "city",
    "group",
    "tier",
    "status",
    "plan_code",
    "ai_credits",
    "gbp_connected",
    "monthly_retainer_inr",
    "account_manager",
    "role",
  ];
  const lines = [header.join(",")];
  for (const c of clients) {
    lines.push(
      [
        c.binding.clientCode,
        c.name,
        c.city ?? "",
        c.binding.groupName,
        c.binding.tier,
        c.binding.status,
        c.planCode,
        c.aiCredits,
        c.gbpConnected ? "YES" : "NO",
        (c.binding.monthlyRetainerPaise / 100).toFixed(2),
        c.binding.accountManagerName,
        c.role,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
