/**
 * Phase 106 — Smart Audience Segmentation Engine
 *
 * Zero-dependency domain engine for:
 * - Unifying CRM Leads & Customers into deduplicated audience contacts
 * - Evaluating multi-condition segment rules (ALL / ANY)
 * - Built-in MSME smart segments (Hot Open, VIP High-Value, Stale, Due Khata, WhatsApp)
 * - Segment KPI rollups (count, phone reachability, total pipeline value, avg score)
 * - OWASP formula-safe CSV audience export
 */

export const CRM_SEGMENTS_RULE_TYPE = "CRM_SMART_SEGMENTS";

export type SegmentMatchMode = "ALL" | "ANY";

export interface SegmentRuleConditions {
  recordTypes?: Array<"LEAD" | "CUSTOMER">;
  temperatures?: Array<"HOT" | "WARM" | "COLD">;
  sources?: string[];
  statuses?: Array<"OPEN" | "WON" | "LOST">;
  tags?: string[];
  minValuePaise?: number | null;
  maxValuePaise?: number | null;
  minScore?: number | null;
  hasPhone?: boolean | null;
  hasEmail?: boolean | null;
  hasDueBalance?: boolean | null;
  inactiveDaysMin?: number | null;
}

export interface CrmSmartSegment {
  id: string;
  name: string;
  description: string;
  color: string;
  matchMode: SegmentMatchMode;
  conditions: SegmentRuleConditions;
  isBuiltIn: boolean;
  createdAt: string;
}

export interface AudienceContact {
  key: string;
  recordType: "LEAD" | "CUSTOMER" | "BOTH";
  leadId: string | null;
  customerId: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  source: string | null;
  status: string | null;
  temperature: string | null;
  score: number;
  estimatedValuePaise: number;
  dueBalancePaise: number;
  tags: string[];
  daysInactive: number;
}

export interface EvaluatedSegmentSummary {
  segment: CrmSmartSegment;
  memberCount: number;
  reachablePhoneCount: number;
  reachablePct: number;
  totalValuePaise: number;
  totalDueBalancePaise: number;
  hotCount: number;
  avgScore: number;
  sampleMembers: AudienceContact[];
}

export const BUILT_IN_SEGMENTS: CrmSmartSegment[] = [
  {
    id: "builtin-hot-open",
    name: "Hot Open Deals",
    description: "Active deals scored HOT ready for immediate closing follow-up.",
    color: "#EF4444",
    matchMode: "ALL",
    conditions: { statuses: ["OPEN"], temperatures: ["HOT"] },
    isBuiltIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "builtin-vip-high-value",
    name: "High-Value Prospects (₹25k+)",
    description: "Leads or buyers with estimated deal value of ₹25,000 or more.",
    color: "#7657F6",
    matchMode: "ALL",
    conditions: { minValuePaise: 2_500_000 },
    isBuiltIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "builtin-stale-followup",
    name: "Stale Open Leads (5d+)",
    description: "Open pipeline deals with no contact or update for 5+ days.",
    color: "#F59E0B",
    matchMode: "ALL",
    conditions: { statuses: ["OPEN"], inactiveDaysMin: 5 },
    isBuiltIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "builtin-whatsapp-reachable",
    name: "WhatsApp Broadcast Ready",
    description: "All unique contacts with a verified mobile number for offers.",
    color: "#10B981",
    matchMode: "ALL",
    conditions: { hasPhone: true },
    isBuiltIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "builtin-khata-due",
    name: "Pending Khata Due",
    description: "Customers with an outstanding credit balance requiring payment reminder.",
    color: "#0EA5E9",
    matchMode: "ALL",
    conditions: { hasDueBalance: true },
    isBuiltIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "builtin-won-repeat",
    name: "Won & Loyal Buyers",
    description: "Closed-won deals or linked customers ideal for referral & repeat offers.",
    color: "#14B8A6",
    matchMode: "ANY",
    conditions: { statuses: ["WON"], tags: ["vip", "wholesale"] },
    isBuiltIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

function daysSince(date: Date | string | null | undefined, nowMs: number): number {
  if (!date) return 0;
  const ms = date instanceof Date ? date.getTime() : Date.parse(date);
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.floor((nowMs - ms) / 86_400_000));
}

export function unifyAudienceContacts(
  leads: Array<{
    id: string;
    customerId: string | null;
    name: string;
    phone: string | null;
    email: string | null;
    company: string | null;
    source: string;
    status: string;
    temperature: string;
    score: number;
    estimatedValuePaise: number;
    tags: string[];
    lastContactedAt: Date | string | null;
    updatedAt: Date | string;
  }>,
  customers: Array<{
    id: string;
    name: string;
    phone: string | null;
    balance: number;
    tags: string[];
    updatedAt: Date | string;
  }>,
  now = new Date(),
): AudienceContact[] {
  const nowMs = now.getTime();
  const byKey = new Map<string, AudienceContact>();
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const usedCustomerIds = new Set<string>();

  for (const lead of leads) {
    const cust = lead.customerId ? customerById.get(lead.customerId) : undefined;
    if (cust) usedCustomerIds.add(cust.id);
    const key = cust ? `cust:${cust.id}` : lead.phone ? `phone:${lead.phone}` : `lead:${lead.id}`;
    const mergedTags = Array.from(
      new Set([...(lead.tags ?? []), ...(cust?.tags ?? [])].map((t) => t.toLowerCase())),
    );
    const inactive = daysSince(lead.lastContactedAt ?? lead.updatedAt, nowMs);

    const existing = byKey.get(key);
    if (existing) {
      existing.estimatedValuePaise += lead.estimatedValuePaise || 0;
      existing.score = Math.max(existing.score, lead.score || 0);
      existing.tags = Array.from(new Set([...existing.tags, ...mergedTags]));
      existing.daysInactive = Math.min(existing.daysInactive, inactive);
      if (cust) existing.recordType = "BOTH";
      continue;
    }

    byKey.set(key, {
      key,
      recordType: cust ? "BOTH" : "LEAD",
      leadId: lead.id,
      customerId: cust?.id ?? null,
      name: lead.name,
      phone: lead.phone ?? cust?.phone ?? null,
      email: lead.email ?? null,
      company: lead.company ?? null,
      source: lead.source,
      status: lead.status,
      temperature: lead.temperature,
      score: lead.score || 0,
      estimatedValuePaise: lead.estimatedValuePaise || 0,
      dueBalancePaise: Math.max(0, cust?.balance ?? 0),
      tags: mergedTags,
      daysInactive: inactive,
    });
  }

  for (const cust of customers) {
    if (usedCustomerIds.has(cust.id)) continue;
    const key = cust.phone ? `phone:${cust.phone}` : `cust:${cust.id}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.customerId = cust.id;
      existing.recordType = "BOTH";
      existing.dueBalancePaise = Math.max(existing.dueBalancePaise, Math.max(0, cust.balance || 0));
      existing.tags = Array.from(
        new Set([...existing.tags, ...(cust.tags ?? []).map((t) => t.toLowerCase())]),
      );
      continue;
    }

    byKey.set(key, {
      key,
      recordType: "CUSTOMER",
      leadId: null,
      customerId: cust.id,
      name: cust.name,
      phone: cust.phone ?? null,
      email: null,
      company: null,
      source: null,
      status: null,
      temperature: null,
      score: cust.balance > 0 ? 60 : 50,
      estimatedValuePaise: 0,
      dueBalancePaise: Math.max(0, cust.balance || 0),
      tags: (cust.tags ?? []).map((t) => t.toLowerCase()),
      daysInactive: daysSince(cust.updatedAt, nowMs),
    });
  }

  return Array.from(byKey.values());
}

export function evaluateSegmentMatch(
  contact: AudienceContact,
  matchMode: SegmentMatchMode,
  c: SegmentRuleConditions,
): boolean {
  const checks: boolean[] = [];

  if (c.recordTypes && c.recordTypes.length > 0) {
    const wantsLead = c.recordTypes.includes("LEAD");
    const wantsCustomer = c.recordTypes.includes("CUSTOMER");
    const ok =
      (wantsLead && (contact.recordType === "LEAD" || contact.recordType === "BOTH")) ||
      (wantsCustomer && (contact.recordType === "CUSTOMER" || contact.recordType === "BOTH"));
    checks.push(ok);
  }
  if (c.temperatures && c.temperatures.length > 0) {
    checks.push(Boolean(contact.temperature && c.temperatures.includes(contact.temperature as "HOT" | "WARM" | "COLD")));
  }
  if (c.sources && c.sources.length > 0) {
    checks.push(Boolean(contact.source && c.sources.includes(contact.source)));
  }
  if (c.statuses && c.statuses.length > 0) {
    checks.push(Boolean(contact.status && c.statuses.includes(contact.status as "OPEN" | "WON" | "LOST")));
  }
  if (c.tags && c.tags.length > 0) {
    const lowerTags = new Set(c.tags.map((t) => t.trim().toLowerCase()));
    checks.push(contact.tags.some((t) => lowerTags.has(t.toLowerCase())));
  }
  if (c.minValuePaise !== null && c.minValuePaise !== undefined) {
    checks.push(contact.estimatedValuePaise >= c.minValuePaise);
  }
  if (c.maxValuePaise !== null && c.maxValuePaise !== undefined) {
    checks.push(contact.estimatedValuePaise <= c.maxValuePaise);
  }
  if (c.minScore !== null && c.minScore !== undefined) {
    checks.push(contact.score >= c.minScore);
  }
  if (c.hasPhone === true) checks.push(Boolean(contact.phone));
  if (c.hasPhone === false) checks.push(!contact.phone);
  if (c.hasEmail === true) checks.push(Boolean(contact.email));
  if (c.hasEmail === false) checks.push(!contact.email);
  if (c.hasDueBalance === true) checks.push(contact.dueBalancePaise > 0);
  if (c.hasDueBalance === false) checks.push(contact.dueBalancePaise <= 0);
  if (c.inactiveDaysMin !== null && c.inactiveDaysMin !== undefined) {
    checks.push(contact.daysInactive >= c.inactiveDaysMin);
  }

  if (checks.length === 0) return true;
  return matchMode === "ANY" ? checks.some(Boolean) : checks.every(Boolean);
}

export function evaluateSegment(
  segment: CrmSmartSegment,
  contacts: AudienceContact[],
): EvaluatedSegmentSummary {
  const members = contacts.filter((ct) => evaluateSegmentMatch(ct, segment.matchMode, segment.conditions));
  const memberCount = members.length;
  const reachablePhoneCount = members.filter((m) => Boolean(m.phone)).length;
  const totalValuePaise = members.reduce((s, m) => s + m.estimatedValuePaise, 0);
  const totalDueBalancePaise = members.reduce((s, m) => s + m.dueBalancePaise, 0);
  const hotCount = members.filter((m) => m.temperature === "HOT").length;
  const avgScore = memberCount > 0 ? Math.round(members.reduce((s, m) => s + m.score, 0) / memberCount) : 0;

  return {
    segment,
    memberCount,
    reachablePhoneCount,
    reachablePct: memberCount > 0 ? Math.round((reachablePhoneCount / memberCount) * 100) : 0,
    totalValuePaise,
    totalDueBalancePaise,
    hotCount,
    avgScore,
    sampleMembers: members.slice(0, 6),
  };
}

export function normalizeCustomSegments(raw: unknown): CrmSmartSegment[] {
  if (!raw || typeof raw !== "object") return [];
  const list = (raw as { customSegments?: unknown }).customSegments;
  if (!Array.isArray(list)) return [];
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((s) => ({
      id: String(s.id ?? "").trim(),
      name: String(s.name ?? "").trim().slice(0, 60),
      description: String(s.description ?? "").trim().slice(0, 180),
      color: /^#[0-9A-Fa-f]{6}$/.test(String(s.color ?? "")) ? String(s.color) : "#7657F6",
      matchMode: (s.matchMode === "ANY" ? "ANY" : "ALL") as SegmentMatchMode,
      conditions: (s.conditions && typeof s.conditions === "object" ? s.conditions : {}) as SegmentRuleConditions,
      isBuiltIn: false,
      createdAt: String(s.createdAt ?? new Date().toISOString()),
    }))
    .filter((s) => s.id && s.name);
}

function csvSafeCell(value: unknown): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatSegmentMembersCsv(segmentName: string, members: AudienceContact[]): string {
  const header = [
    "Segment",
    "Name",
    "Type",
    "Phone",
    "Email",
    "Source",
    "Status",
    "Temperature",
    "Score",
    "Pipeline Value INR",
    "Khata Due INR",
    "Tags",
    "Days Inactive",
  ];
  const rows = members.map((m) => [
    segmentName,
    m.name,
    m.recordType,
    m.phone ?? "",
    m.email ?? "",
    m.source ?? "",
    m.status ?? "",
    m.temperature ?? "",
    m.score,
    (m.estimatedValuePaise / 100).toFixed(2),
    (m.dueBalancePaise / 100).toFixed(2),
    m.tags.join("; "),
    m.daysInactive,
  ]);
  return [header, ...rows].map((r) => r.map(csvSafeCell).join(",")).join("\n");
}
