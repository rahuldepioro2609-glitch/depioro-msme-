import type { PlanCode } from "./enums.js";

export const WORKSPACE_FEATURES = [
  "workspace.rbac",
  "workspace.api_keys",
  "workspace.webhooks",
  "workspace.audit_export",
  "workspace.custom_branding",
  "workspace.multi_branch",
  "workspace.priority_support",
] as const;

export type WorkspaceFeatureKey = (typeof WORKSPACE_FEATURES)[number];

export interface WorkspaceFeatureMeta {
  key: WorkspaceFeatureKey;
  label: string;
  description: string;
  minPlan: PlanCode;
}

export const WORKSPACE_FEATURE_META: Record<WorkspaceFeatureKey, WorkspaceFeatureMeta> = {
  "workspace.rbac": {
    key: "workspace.rbac",
    label: "Team Roles & RBAC",
    description: "Assign Owner, Admin, Manager, Marketer, Staff, and Viewer permissions.",
    minPlan: "FREE",
  },
  "workspace.api_keys": {
    key: "workspace.api_keys",
    label: "Scoped Workspace API Keys",
    description: "Generate dp_live_* integration tokens with granular read/write scopes.",
    minPlan: "FREE",
  },
  "workspace.webhooks": {
    key: "workspace.webhooks",
    label: "Outbound Signed Webhooks",
    description: "Stream real-time HMAC-SHA256 signed events to external apps and ERPs.",
    minPlan: "FREE",
  },
  "workspace.custom_branding": {
    key: "workspace.custom_branding",
    label: "Custom Brand Kit",
    description: "Custom store logo, cover banner, brand palette, and social links.",
    minPlan: "STARTER",
  },
  "workspace.audit_export": {
    key: "workspace.audit_export",
    label: "Compliance Audit Export",
    description: "Download OWASP-safe CSV and JSON governance audit logs.",
    minPlan: "STARTER",
  },
  "workspace.multi_branch": {
    key: "workspace.multi_branch",
    label: "Multi-Branch Operations",
    description: "Manage multiple branches with branch codes, hours, and consolidated switching.",
    minPlan: "PROFESSIONAL",
  },
  "workspace.priority_support": {
    key: "workspace.priority_support",
    label: "Priority Support SLA",
    description: "Dedicated escalation queue and priority onboarding assistance.",
    minPlan: "BUSINESS",
  },
};

export interface WorkspaceQuotas {
  maxBusinesses: number;
  maxMembers: number;
  maxApiKeys: number;
  maxWebhooks: number;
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
    },
  },
  STARTER: {
    planCode: "STARTER",
    quotas: {
      maxBusinesses: 2,
      maxMembers: 5,
      maxApiKeys: 5,
      maxWebhooks: 5,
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
    },
  },
  PROFESSIONAL: {
    planCode: "PROFESSIONAL",
    quotas: {
      maxBusinesses: 5,
      maxMembers: 15,
      maxApiKeys: 10,
      maxWebhooks: 10,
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
    },
  },
  BUSINESS: {
    planCode: "BUSINESS",
    quotas: {
      maxBusinesses: 15,
      maxMembers: 50,
      maxApiKeys: 25,
      maxWebhooks: 25,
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
  planOverrides?: { maxBusinesses?: number; monthlyCredits?: number },
) {
  const normalizedCode: PlanCode =
    planCode && planCode in PLAN_ENTITLEMENTS ? (planCode as PlanCode) : "FREE";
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
    ...(planOverrides?.maxBusinesses ? { maxBusinesses: planOverrides.maxBusinesses } : {}),
    ...(planOverrides?.monthlyCredits ? { monthlyCredits: planOverrides.monthlyCredits } : {}),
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
): boolean {
  const resolved = resolveWorkspaceEntitlements(planCode, rawOverrides);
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
