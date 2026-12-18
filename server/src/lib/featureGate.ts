import type { NextFunction, Request, Response } from "express";
import {
  PLAN_ENTITLEMENTS,
  PLAN_TIER_ORDER,
  WORKSPACE_FEATURE_META,
  WORKSPACE_FEATURES,
  type FeatureCategory,
  type PlanCode,
  type WorkspaceFeatureKey,
} from "@depioro/shared";
import { biz } from "./auth.js";
import {
  assertFeatureAllowed,
  assertQuotaAvailable,
  getWorkspaceEntitlementSnapshot,
  type QuotaResource,
  type WorkspaceEntitlementSnapshot,
} from "./entitlements.js";
import { HttpError } from "./http.js";

const ENTITLEMENT_CACHE_SYMBOL = Symbol("depioro.entitlementSnapshot");

type RequestWithEntitlements = Request & {
  [ENTITLEMENT_CACHE_SYMBOL]?: WorkspaceEntitlementSnapshot;
};

export interface FeatureGateEvaluation {
  feature: WorkspaceFeatureKey;
  label: string;
  category: FeatureCategory;
  allowed: boolean;
  overridden: boolean;
  currentPlan: PlanCode;
  effectivePlan: PlanCode;
  requiredPlan: PlanCode;
  subscriptionStatus: string;
  reason: string | null;
  upgradeUrl: string;
}

export interface PlanComparisonMatrix {
  plans: PlanCode[];
  quotas: Array<{
    key: string;
    label: string;
    values: Record<PlanCode, number>;
  }>;
  features: Array<{
    key: WorkspaceFeatureKey;
    label: string;
    description: string;
    category: FeatureCategory;
    minPlan: PlanCode;
    availability: Record<PlanCode, boolean>;
  }>;
}

/**
 * Loads and memoizes the workspace entitlement snapshot on the current Express request
 * so stacked feature & quota middlewares execute only one DB round-trip per HTTP request.
 */
export async function loadRequestEntitlements(
  req: Request,
  loader: (businessId: string) => Promise<WorkspaceEntitlementSnapshot> = getWorkspaceEntitlementSnapshot,
): Promise<WorkspaceEntitlementSnapshot> {
  const typed = req as RequestWithEntitlements;
  if (typed[ENTITLEMENT_CACHE_SYMBOL]) {
    return typed[ENTITLEMENT_CACHE_SYMBOL]!;
  }
  const current = biz(req);
  const snapshot = await loader(current.id);
  typed[ENTITLEMENT_CACHE_SYMBOL] = snapshot;
  return snapshot;
}

/**
 * Non-throwing dry-run evaluator used by /billing/entitlements/check and paywall UI previews.
 */
export function evaluateFeatureGateAccess(
  snapshot: WorkspaceEntitlementSnapshot,
  feature: WorkspaceFeatureKey,
): FeatureGateEvaluation {
  const meta = WORKSPACE_FEATURE_META[feature];
  const entry = snapshot.features.find((f) => f.key === feature);
  const allowed = Boolean(entry?.enabled);
  const degraded = snapshot.effectivePlanCode !== snapshot.planCode;

  return {
    feature,
    label: meta.label,
    category: meta.category,
    allowed,
    overridden: Boolean(entry?.overridden),
    currentPlan: snapshot.planCode,
    effectivePlan: snapshot.effectivePlanCode,
    requiredPlan: meta.minPlan,
    subscriptionStatus: snapshot.subscriptionStatus,
    reason: allowed
      ? null
      : degraded
        ? `Subscription is ${snapshot.subscriptionStatus}; paid features paused until renewed.`
        : `Requires ${meta.minPlan} plan or higher.`,
    upgradeUrl: "/billing",
  };
}

/**
 * Express middleware enforcing a canonical platform feature flag with per-request memoization
 * and standardized response headers (`X-Depioro-Plan`, `X-Depioro-Feature`).
 */
export function requirePlanFeature(
  feature: WorkspaceFeatureKey,
  loader?: (businessId: string) => Promise<WorkspaceEntitlementSnapshot>,
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const snapshot = await loadRequestEntitlements(req, loader);
      res.setHeader("X-Depioro-Plan", snapshot.effectivePlanCode);
      res.setHeader("X-Depioro-Feature", feature);
      assertFeatureAllowed(snapshot, feature);
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Express middleware enforcing a live workspace resource quota (`members`, `apiKeys`, `webhooks`, `businesses`, `workflows`, `leads`).
 */
export function requirePlanQuota(
  resource: QuotaResource,
  loader?: (businessId: string) => Promise<WorkspaceEntitlementSnapshot>,
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const snapshot = await loadRequestEntitlements(req, loader);
      res.setHeader("X-Depioro-Plan", snapshot.effectivePlanCode);
      assertQuotaAvailable(snapshot, resource);
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Express middleware enforcing a minimum subscription tier (`FREE < STARTER < PROFESSIONAL < BUSINESS`).
 */
export function requireMinimumPlan(
  minPlan: PlanCode,
  loader?: (businessId: string) => Promise<WorkspaceEntitlementSnapshot>,
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const snapshot = await loadRequestEntitlements(req, loader);
      res.setHeader("X-Depioro-Plan", snapshot.effectivePlanCode);
      if (PLAN_TIER_ORDER[snapshot.effectivePlanCode] < PLAN_TIER_ORDER[minPlan]) {
        throw new HttpError(
          402,
          `This capability requires the ${minPlan} plan or higher (effective plan: ${snapshot.effectivePlanCode}). Upgrade in Billing & Plans.`,
          undefined,
          {
            code: "PLAN_TIER_REQUIRED",
            requiredPlan: minPlan,
            currentPlan: snapshot.planCode,
            effectivePlan: snapshot.effectivePlanCode,
            subscriptionStatus: snapshot.subscriptionStatus,
            upgradeUrl: "/billing",
          },
        );
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Builds the canonical 4-tier × 14-feature + 7-quota comparison matrix for Billing & Upgrade UIs.
 */
export function buildPlanComparisonMatrix(): PlanComparisonMatrix {
  const plans: PlanCode[] = ["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"];
  const quotaDefs: Array<{ key: keyof typeof PLAN_ENTITLEMENTS.FREE.quotas; label: string }> = [
    { key: "monthlyCredits", label: "Monthly AI Credits" },
    { key: "maxBusinesses", label: "Business Profiles / Branches" },
    { key: "maxMembers", label: "Team Members & Invites" },
    { key: "maxWorkflows", label: "Active Automation Workflows" },
    { key: "maxLeads", label: "CRM Leads Capacity" },
    { key: "maxApiKeys", label: "Scoped API Keys" },
    { key: "maxWebhooks", label: "Outbound Webhooks" },
  ];

  return {
    plans,
    quotas: quotaDefs.map((q) => ({
      key: q.key,
      label: q.label,
      values: {
        FREE: PLAN_ENTITLEMENTS.FREE.quotas[q.key],
        STARTER: PLAN_ENTITLEMENTS.STARTER.quotas[q.key],
        PROFESSIONAL: PLAN_ENTITLEMENTS.PROFESSIONAL.quotas[q.key],
        BUSINESS: PLAN_ENTITLEMENTS.BUSINESS.quotas[q.key],
      },
    })),
    features: WORKSPACE_FEATURES.map((key) => {
      const meta = WORKSPACE_FEATURE_META[key];
      return {
        key,
        label: meta.label,
        description: meta.description,
        category: meta.category,
        minPlan: meta.minPlan,
        availability: {
          FREE: PLAN_ENTITLEMENTS.FREE.features[key],
          STARTER: PLAN_ENTITLEMENTS.STARTER.features[key],
          PROFESSIONAL: PLAN_ENTITLEMENTS.PROFESSIONAL.features[key],
          BUSINESS: PLAN_ENTITLEMENTS.BUSINESS.features[key],
        },
      };
    }),
  };
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/** OWASP formula-safe CSV export of workspace feature entitlements and quota utilization. */
export function formatEntitlementMatrixCsv(snapshot: WorkspaceEntitlementSnapshot): string {
  const header = ["Type", "Key", "Label", "Category", "Status / Usage", "Plan Requirement", "Overridden"].join(",");
  const featureLines = snapshot.features.map((f) =>
    [
      csvSafeCell("FEATURE"),
      csvSafeCell(f.key),
      csvSafeCell(f.label),
      csvSafeCell(f.category),
      csvSafeCell(f.enabled ? "ENABLED" : "LOCKED"),
      csvSafeCell(f.minPlan),
      csvSafeCell(f.overridden ? "YES" : "NO"),
    ].join(","),
  );

  const quotaEntries: Array<[string, string, { used: number; limit: number; percentUsed: number }]> = [
    ["members", "Team Members & Invites", snapshot.quotas.members],
    ["apiKeys", "Active API Keys", snapshot.quotas.apiKeys],
    ["webhooks", "Outbound Webhooks", snapshot.quotas.webhooks],
    ["businesses", "Business Profiles", snapshot.quotas.businesses],
    ["workflows", "Automation Workflows", snapshot.quotas.workflows],
    ["leads", "CRM Leads", snapshot.quotas.leads],
  ];

  const quotaLines = quotaEntries.map(([key, label, q]) =>
    [
      csvSafeCell("QUOTA"),
      csvSafeCell(key),
      csvSafeCell(label),
      csvSafeCell("QUOTA"),
      csvSafeCell(`${q.used} / ${q.limit} (${q.percentUsed}%)`),
      csvSafeCell(snapshot.effectivePlanCode),
      csvSafeCell("NO"),
    ].join(","),
  );

  return [header, ...featureLines, ...quotaLines].join("\n");
}
