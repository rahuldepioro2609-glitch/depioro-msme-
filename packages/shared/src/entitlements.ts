import type { PlanCode } from "./enums.js";

export const WORKSPACE_FEATURES = [
  "workspace.rbac",
  "workspace.api_keys",
  "workspace.webhooks",
  "workspace.audit_export",
  "workspace.custom_branding",
  "workspace.multi_branch",
  "workspace.priority_support",
  "seo.geogrid",
  "reputation.auto_reply",
  "whatsapp.cloud_api",
  "crm.pipeline",
  "automation.workflows",
  "agents.autonomous",
  "bi.executive_reports",
] as const;

export type WorkspaceFeatureKey = (typeof WORKSPACE_FEATURES)[number];

export type FeatureCategory = "WORKSPACE" | "GROWTH" | "AI_AGENTS";

export interface WorkspaceFeatureMeta {
  key: WorkspaceFeatureKey;
  label: string;
  description: string;
  minPlan: PlanCode;
  category: FeatureCategory;
}

export const PLAN_TIER_ORDER: Record<PlanCode, number> = {
  FREE: 0,
  STARTER: 1,
  PROFESSIONAL: 2,
  BUSINESS: 3,
};

export const WORKSPACE_FEATURE_META: Record<WorkspaceFeatureKey, WorkspaceFeatureMeta> = {
  "workspace.rbac": {
    key: "workspace.rbac",
    label: "Team Roles & RBAC",
    description: "Assign Owner, Admin, Manager, Marketer, Staff, and Viewer permissions.",
    minPlan: "FREE",
    category: "WORKSPACE",
  },
  "workspace.api_keys": {
    key: "workspace.api_keys",
    label: "Scoped Workspace API Keys",
    description: "Generate dp_live_* integration tokens with granular read/write scopes.",
    minPlan: "FREE",
    category: "WORKSPACE",
  },
  "workspace.webhooks": {
    key: "workspace.webhooks",
    label: "Outbound Signed Webhooks",
    description: "Stream real-time HMAC-SHA256 signed events to external apps and ERPs.",
    minPlan: "FREE",
    category: "WORKSPACE",
  },
  "workspace.custom_branding": {
    key: "workspace.custom_branding",
    label: "Custom Brand Kit",
    description: "Custom store logo, cover banner, brand palette, and social links.",
    minPlan: "STARTER",
    category: "WORKSPACE",
  },
  "workspace.audit_export": {
    key: "workspace.audit_export",
    label: "Compliance Audit Export",
    description: "Download OWASP-safe CSV and JSON governance audit logs.",
    minPlan: "STARTER",
    category: "WORKSPACE",
  },
  "workspace.multi_branch": {
    key: "workspace.multi_branch",
    label: "Multi-Branch Operations",
    description: "Manage multiple branches with branch codes, hours, and consolidated switching.",
    minPlan: "PROFESSIONAL",
    category: "WORKSPACE",
  },
  "workspace.priority_support": {
    key: "workspace.priority_support",
    label: "Priority Support SLA",
    description: "Dedicated escalation queue and priority onboarding assistance.",
    minPlan: "BUSINESS",
    category: "WORKSPACE",
  },
  "seo.geogrid": {
    key: "seo.geogrid",
    label: "Geo-Grid Rank Matrix & Radar",
    description: "Multi-point local rank heatmaps, SoLV tracking, and competitor radar.",
    minPlan: "STARTER",
    category: "GROWTH",
  },
  "reputation.auto_reply": {
    key: "reputation.auto_reply",
    label: "Auto-Reply & Smart Review Funnel",
    description: "Automated Google review replies, SLA escalation, and smart rating funnels.",
    minPlan: "STARTER",
    category: "GROWTH",
  },
  "whatsapp.cloud_api": {
    key: "whatsapp.cloud_api",
    label: "WhatsApp Cloud API & Chatbots",
    description: "2-way shared team inbox, Meta templates, broadcasts, and keyword chatbots.",
    minPlan: "STARTER",
    category: "GROWTH",
  },
  "crm.pipeline": {
    key: "crm.pipeline",
    label: "CRM Pipeline & Lead Attribution",
    description: "Kanban deals, Contact 360, AI lead scoring, and revenue attribution.",
    minPlan: "STARTER",
    category: "GROWTH",
  },
  "automation.workflows": {
    key: "automation.workflows",
    label: "No-Code Automation & Drips",
    description: "Event-driven visual workflows, drip sequences, and missed-call text-back.",
    minPlan: "PROFESSIONAL",
    category: "AI_AGENTS",
  },
  "agents.autonomous": {
    key: "agents.autonomous",
    label: "Autonomous AI Agents & Copilot",
    description: "Growth Copilot, SEO/Reputation/Campaign/Watchdog agents with approval gates.",
    minPlan: "PROFESSIONAL",
    category: "AI_AGENTS",
  },
  "bi.executive_reports": {
    key: "bi.executive_reports",
    label: "Executive BI, Anomalies & Evals",
    description: "Automated white-label executive PDF/WhatsApp reports, anomaly alerts, and AI evals.",
    minPlan: "BUSINESS",
    category: "AI_AGENTS",
  },
};

export interface WorkspaceQuotas {
  maxBusinesses: number;
  maxMembers: number;
  maxApiKeys: number;
  maxWebhooks: number;
  maxWorkflows: number;
  maxLeads: number;
  monthlyCredits: number;
}

export interface PlanEntitlementConfig {
  planCode: PlanCode;
  quotas: WorkspaceQuotas;
  features: Record<WorkspaceFeatureKey, boolean>;
}

export const PLAN_ENTITLEMENTS: Record<PlanCode, PlanEntitlementConfig> = {
  FREE: {
    planCode: "FREE",
    quotas: {
      maxBusinesses: 1,
      maxMembers: 2,
      maxApiKeys: 2,
      maxWebhooks: 2,
      maxWorkflows: 2,
      maxLeads: 100,
      monthlyCredits: 50,
    },
    features: {
      "workspace.rbac": true,
      "workspace.api_keys": true,
      "workspace.webhooks": true,
      "workspace.custom_branding": false,
      "workspace.audit_export": false,
      "workspace.multi_branch": false,
      "workspace.priority_support": false,
      "seo.geogrid": false,
      "reputation.auto_reply": false,
      "whatsapp.cloud_api": false,
      "crm.pipeline": false,
      "automation.workflows": false,
      "agents.autonomous": false,
      "bi.executive_reports": false,
    },
  },
  STARTER: {
    planCode: "STARTER",
    quotas: {
      maxBusinesses: 2,
      maxMembers: 5,
      maxApiKeys: 5,
      maxWebhooks: 5,
      maxWorkflows: 10,
      maxLeads: 1000,
      monthlyCredits: 300,
    },
    features: {
      "workspace.rbac": true,
      "workspace.api_keys": true,
      "workspace.webhooks": true,
      "workspace.custom_branding": true,
      "workspace.audit_export": true,
      "workspace.multi_branch": false,
      "workspace.priority_support": false,
      "seo.geogrid": true,
      "reputation.auto_reply": true,
      "whatsapp.cloud_api": true,
      "crm.pipeline": true,
      "automation.workflows": false,
      "agents.autonomous": false,
      "bi.executive_reports": false,
    },
  },
  PROFESSIONAL: {
    planCode: "PROFESSIONAL",
    quotas: {
      maxBusinesses: 5,
      maxMembers: 15,
      maxApiKeys: 10,
      maxWebhooks: 10,
      maxWorkflows: 50,
      maxLeads: 10000,
      monthlyCredits: 1500,
    },
    features: {
      "workspace.rbac": true,
      "workspace.api_keys": true,
      "workspace.webhooks": true,
      "workspace.custom_branding": true,
      "workspace.audit_export": true,
      "workspace.multi_branch": true,
      "workspace.priority_support": false,
      "seo.geogrid": true,
      "reputation.auto_reply": true,
      "whatsapp.cloud_api": true,
      "crm.pipeline": true,
      "automation.workflows": true,
      "agents.autonomous": true,
      "bi.executive_reports": false,
    },
  },
  BUSINESS: {
    planCode: "BUSINESS",
    quotas: {
      maxBusinesses: 15,
      maxMembers: 50,
      maxApiKeys: 25,
      maxWebhooks: 25,
      maxWorkflows: 250,
      maxLeads: 100000,
      monthlyCredits: 5000,
    },
    features: {
      "workspace.rbac": true,
      "workspace.api_keys": true,
      "workspace.webhooks": true,
      "workspace.custom_branding": true,
      "workspace.audit_export": true,
      "workspace.multi_branch": true,
      "workspace.priority_support": true,
      "seo.geogrid": true,
      "reputation.auto_reply": true,
      "whatsapp.cloud_api": true,
      "crm.pipeline": true,
      "automation.workflows": true,
      "agents.autonomous": true,
      "bi.executive_reports": true,
    },
  },
};

export interface QuotaUsageStatus {
  used: number;
  limit: number;
  remaining: number;
  percentUsed: number;
  exceeded: boolean;
}

/**
 * Resolves the effective plan tier based on subscription billing status.
 * CANCELLED or PAST_DUE subscriptions fall back to FREE entitlements for paid features.
 */
export function resolveEffectivePlanCode(
  planCode: PlanCode | string | null | undefined,
  subscriptionStatus?: string | null,
): PlanCode {
  const normalizedCode: PlanCode =
    planCode && planCode in PLAN_ENTITLEMENTS ? (planCode as PlanCode) : "FREE";
  const status = String(subscriptionStatus ?? "ACTIVE").toUpperCase();
  if (status === "CANCELLED" || status === "PAST_DUE") {
    return "FREE";
  }
  return normalizedCode;
}

export function sanitizeFeatureOverrides(raw: unknown): Partial<Record<WorkspaceFeatureKey, boolean>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const valid = new Set<string>(WORKSPACE_FEATURES);
  const out: Partial<Record<WorkspaceFeatureKey, boolean>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (valid.has(k) && typeof v === "boolean") {
      out[k as WorkspaceFeatureKey] = v;
    }
  }
  return out;
}

export function resolveWorkspaceEntitlements(
  planCode: PlanCode | string | null | undefined,
  rawOverrides?: unknown,
  planOverrides?: { maxBusinesses?: number; monthlyCredits?: number; subscriptionStatus?: string | null },
) {
  const normalizedCode = resolveEffectivePlanCode(planCode, planOverrides?.subscriptionStatus);
  const base = PLAN_ENTITLEMENTS[normalizedCode];
  const overrides = sanitizeFeatureOverrides(rawOverrides);

  const features = { ...base.features };
  for (const [k, v] of Object.entries(overrides)) {
    if (typeof v === "boolean") {
      features[k as WorkspaceFeatureKey] = v;
    }
  }

  const quotas: WorkspaceQuotas = {
    ...base.quotas,
    ...(planOverrides?.maxBusinesses && normalizedCode !== "FREE" ? { maxBusinesses: planOverrides.maxBusinesses } : {}),
    ...(planOverrides?.monthlyCredits && normalizedCode !== "FREE" ? { monthlyCredits: planOverrides.monthlyCredits } : {}),
  };

  return {
    planCode: normalizedCode,
    quotas,
    features,
    overrides,
  };
}

export function isWorkspaceFeatureEnabled(
  planCode: PlanCode | string | null | undefined,
  feature: WorkspaceFeatureKey,
  rawOverrides?: unknown,
  subscriptionStatus?: string | null,
): boolean {
  const resolved = resolveWorkspaceEntitlements(planCode, rawOverrides, { subscriptionStatus });
  return Boolean(resolved.features[feature]);
}

export function evaluateQuota(used: number, limit: number): QuotaUsageStatus {
  const safeUsed = Math.max(0, Math.floor(used));
  const safeLimit = Math.max(0, Math.floor(limit));
  const remaining = Math.max(0, safeLimit - safeUsed);
  const percentUsed = safeLimit === 0 ? 100 : Math.min(100, Math.round((safeUsed / safeLimit) * 100));
  return {
    used: safeUsed,
    limit: safeLimit,
    remaining,
    percentUsed,
    exceeded: safeUsed >= safeLimit,
  };
}
