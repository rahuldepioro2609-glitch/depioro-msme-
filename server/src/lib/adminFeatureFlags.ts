import { createHash } from "node:crypto";

// Zero-dependency Feature Flags & Staged Rollout domain engine (P153).

export const FEATURE_FLAGS_SETTING_KEY = "admin_feature_flags";
export const VALID_FLAG_KEY_RE = /^[a-z][a-z0-9_]{2,48}$/;
export const VALID_FLAG_PLANS = ["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"] as const;

export interface FeatureFlagRecord {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  rolloutPercentage: number; // 0..100
  targetPlans: string[]; // empty = all plans
  allowBusinessIds: string[];
  denyBusinessIds: string[];
  updatedAt: string;
  updatedById: string | null;
}

export type FlagEvaluationReason =
  | "KILL_SWITCH_OFF"
  | "DENY_LIST"
  | "ALLOW_LIST"
  | "PLAN_EXCLUDED"
  | "FULL_ROLLOUT"
  | "ROLLOUT_ZERO"
  | "PERCENTAGE_IN"
  | "PERCENTAGE_OUT";

export interface FlagEvaluationResult {
  key: string;
  businessId: string;
  planCode: string;
  enabled: boolean;
  bucket: number; // 0..99 deterministic hash bucket
  reason: FlagEvaluationReason;
}

const NOW_ISO = "2026-12-20T00:00:00.000Z";

export const DEFAULT_FEATURE_FLAGS: FeatureFlagRecord[] = [
  {
    key: "ai_growth_copilot_v2",
    name: "AI Growth Copilot v2",
    description: "Next-gen multi-step Copilot with live review, Khata, and CRM grounding.",
    enabled: true,
    rolloutPercentage: 100,
    targetPlans: [],
    allowBusinessIds: [],
    denyBusinessIds: [],
    updatedAt: NOW_ISO,
    updatedById: null,
  },
  {
    key: "geogrid_7x7_scans",
    name: "Geo-Grid 7×7 Rank Scans",
    description: "High-density 49-pin local SEO rank matrix for Pro and Business tiers.",
    enabled: true,
    rolloutPercentage: 50,
    targetPlans: ["PROFESSIONAL", "BUSINESS"],
    allowBusinessIds: [],
    denyBusinessIds: [],
    updatedAt: NOW_ISO,
    updatedById: null,
  },
  {
    key: "whatsapp_auto_chatbot",
    name: "WhatsApp Auto-Chatbot Flows",
    description: "Keyword auto-responders and after-hours away rules over WhatsApp Cloud API.",
    enabled: true,
    rolloutPercentage: 100,
    targetPlans: ["STARTER", "PROFESSIONAL", "BUSINESS"],
    allowBusinessIds: [],
    denyBusinessIds: [],
    updatedAt: NOW_ISO,
    updatedById: null,
  },
  {
    key: "agency_custom_domains",
    name: "Agency Custom Domains",
    description: "White-label custom agency hostnames with DNS TXT ownership verification.",
    enabled: true,
    rolloutPercentage: 25,
    targetPlans: ["BUSINESS"],
    allowBusinessIds: [],
    denyBusinessIds: [],
    updatedAt: NOW_ISO,
    updatedById: null,
  },
  {
    key: "stripe_intl_billing",
    name: "Stripe International Billing",
    description: "USD and EUR multi-currency subscriptions via Stripe Checkout.",
    enabled: false,
    rolloutPercentage: 0,
    targetPlans: ["PROFESSIONAL", "BUSINESS"],
    allowBusinessIds: [],
    denyBusinessIds: [],
    updatedAt: NOW_ISO,
    updatedById: null,
  },
  {
    key: "instant_prospect_audits",
    name: "Instant Prospecting Audits",
    description: "Shareable white-label agency prospecting audit reports with CRM lead conversion.",
    enabled: true,
    rolloutPercentage: 100,
    targetPlans: ["BUSINESS"],
    allowBusinessIds: [],
    denyBusinessIds: [],
    updatedAt: NOW_ISO,
    updatedById: null,
  },
];

function cleanIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const trimmed = String(item ?? "").trim();
    if (!trimmed || trimmed.length > 80 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= 200) break;
  }
  return out;
}

function cleanPlansList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const validSet = new Set<string>(VALID_FLAG_PLANS);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const upper = String(item ?? "").trim().toUpperCase();
    if (!validSet.has(upper) || seen.has(upper)) continue;
    seen.add(upper);
    out.push(upper);
  }
  return out;
}

function clampPct(value: unknown, fallback = 0): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(0, Math.min(100, n));
}

export function validateFeatureFlagInput(input: {
  key: string;
  name: string;
  description?: string;
  enabled?: boolean;
  rolloutPercentage?: number;
  targetPlans?: string[];
  allowBusinessIds?: string[];
  denyBusinessIds?: string[];
  updatedById?: string | null;
  now?: Date;
}): { valid: true; record: FeatureFlagRecord } | { valid: false; error: string } {
  const key = String(input.key ?? "").trim().toLowerCase();
  if (!VALID_FLAG_KEY_RE.test(key)) {
    return { valid: false, error: "Flag key must be 3–49 lowercase snake_case characters starting with a letter." };
  }
  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) {
    return { valid: false, error: "Flag name must be between 2 and 80 characters." };
  }
  const description = String(input.description ?? "").trim().slice(0, 300);
  const record: FeatureFlagRecord = {
    key,
    name,
    description,
    enabled: Boolean(input.enabled ?? false),
    rolloutPercentage: clampPct(input.rolloutPercentage, input.enabled ? 100 : 0),
    targetPlans: cleanPlansList(input.targetPlans),
    allowBusinessIds: cleanIdList(input.allowBusinessIds),
    denyBusinessIds: cleanIdList(input.denyBusinessIds),
    updatedAt: (input.now ?? new Date()).toISOString(),
    updatedById: input.updatedById ?? null,
  };
  return { valid: true, record };
}

export function normalizeFeatureFlagsStore(raw: unknown): FeatureFlagRecord[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_FEATURE_FLAGS.map((f) => ({ ...f, targetPlans: [...f.targetPlans], allowBusinessIds: [...f.allowBusinessIds], denyBusinessIds: [...f.denyBusinessIds] }));
  }
  const byKey = new Map<string, FeatureFlagRecord>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const key = String(obj.key ?? "").trim().toLowerCase();
    if (!VALID_FLAG_KEY_RE.test(key)) continue;
    const name = String(obj.name ?? key).trim().slice(0, 80) || key;
    byKey.set(key, {
      key,
      name,
      description: String(obj.description ?? "").trim().slice(0, 300),
      enabled: Boolean(obj.enabled),
      rolloutPercentage: clampPct(obj.rolloutPercentage, 0),
      targetPlans: cleanPlansList(obj.targetPlans),
      allowBusinessIds: cleanIdList(obj.allowBusinessIds),
      denyBusinessIds: cleanIdList(obj.denyBusinessIds),
      updatedAt: typeof obj.updatedAt === "string" && obj.updatedAt ? obj.updatedAt : NOW_ISO,
      updatedById: typeof obj.updatedById === "string" ? obj.updatedById : null,
    });
  }
  return Array.from(byKey.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export function computeRolloutBucket(flagKey: string, businessId: string): number {
  const digest = createHash("sha256").update(`${flagKey}:${businessId}`).digest();
  // Read first 4 bytes as unsigned 32-bit int and map stably to 0..99.
  const value = digest.readUInt32BE(0);
  return value % 100;
}

export function evaluateFeatureFlag(
  flag: FeatureFlagRecord,
  context: { businessId: string; planCode?: string | null },
): FlagEvaluationResult {
  const businessId = String(context.businessId ?? "").trim();
  const planCode = String(context.planCode ?? "FREE").trim().toUpperCase() || "FREE";
  const bucket = computeRolloutBucket(flag.key, businessId);

  if (!flag.enabled) {
    return { key: flag.key, businessId, planCode, enabled: false, bucket, reason: "KILL_SWITCH_OFF" };
  }
  if (businessId && flag.denyBusinessIds.includes(businessId)) {
    return { key: flag.key, businessId, planCode, enabled: false, bucket, reason: "DENY_LIST" };
  }
  if (businessId && flag.allowBusinessIds.includes(businessId)) {
    return { key: flag.key, businessId, planCode, enabled: true, bucket, reason: "ALLOW_LIST" };
  }
  if (flag.targetPlans.length > 0 && !flag.targetPlans.includes(planCode)) {
    return { key: flag.key, businessId, planCode, enabled: false, bucket, reason: "PLAN_EXCLUDED" };
  }
  if (flag.rolloutPercentage >= 100) {
    return { key: flag.key, businessId, planCode, enabled: true, bucket, reason: "FULL_ROLLOUT" };
  }
  if (flag.rolloutPercentage <= 0) {
    return { key: flag.key, businessId, planCode, enabled: false, bucket, reason: "ROLLOUT_ZERO" };
  }
  if (bucket < flag.rolloutPercentage) {
    return { key: flag.key, businessId, planCode, enabled: true, bucket, reason: "PERCENTAGE_IN" };
  }
  return { key: flag.key, businessId, planCode, enabled: false, bucket, reason: "PERCENTAGE_OUT" };
}

export function summarizeFeatureFlags(flags: FeatureFlagRecord[]) {
  const total = flags.length;
  const enabled = flags.filter((f) => f.enabled).length;
  const disabled = total - enabled;
  const staged = flags.filter((f) => f.enabled && f.rolloutPercentage > 0 && f.rolloutPercentage < 100).length;
  const fullRollout = flags.filter((f) => f.enabled && f.rolloutPercentage >= 100).length;
  return { total, enabled, disabled, staged, fullRollout };
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatFeatureFlagsCsv(flags: FeatureFlagRecord[]): string {
  const header = ["Key", "Name", "Enabled", "Rollout %", "Target Plans", "Allow IDs", "Deny IDs", "Description", "Updated At"];
  const lines = [header.map(escapeCsvCell).join(",")];
  for (const f of flags) {
    lines.push(
      [
        f.key,
        f.name,
        f.enabled ? "TRUE" : "FALSE",
        f.rolloutPercentage,
        f.targetPlans.join("|") || "ALL",
        f.allowBusinessIds.join("|"),
        f.denyBusinessIds.join("|"),
        f.description,
        f.updatedAt,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
