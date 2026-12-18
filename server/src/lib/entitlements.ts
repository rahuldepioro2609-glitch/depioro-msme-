import type { NextFunction, Request, Response } from "express";
import {
  WORKSPACE_FEATURE_META,
  WORKSPACE_FEATURES,
  evaluateQuota,
  resolveWorkspaceEntitlements,
  type FeatureCategory,
  type PlanCode,
  type QuotaUsageStatus,
  type WorkspaceFeatureKey,
} from "@depioro/shared";
import { prisma } from "../db.js";
import { biz } from "./auth.js";
import { HttpError } from "./http.js";

export type QuotaResource = "members" | "apiKeys" | "webhooks" | "businesses" | "workflows" | "leads";

export interface WorkspaceEntitlementSnapshot {
  businessId: string;
  planCode: PlanCode;
  effectivePlanCode: PlanCode;
  planName: string;
  subscriptionStatus: string;
  aiCredits: number;
  overrides: Partial<Record<WorkspaceFeatureKey, boolean>>;
  features: Array<{
    key: WorkspaceFeatureKey;
    label: string;
    description: string;
    minPlan: PlanCode;
    category: FeatureCategory;
    enabled: boolean;
    overridden: boolean;
  }>;
  quotas: {
    members: QuotaUsageStatus;
    apiKeys: QuotaUsageStatus;
    webhooks: QuotaUsageStatus;
    businesses: QuotaUsageStatus;
    workflows: QuotaUsageStatus;
    leads: QuotaUsageStatus;
    monthlyCredits: number;
  };
}

export function buildEntitlementSnapshot(input: {
  businessId: string;
  planCode: PlanCode | string | null | undefined;
  planName?: string | null;
  subscriptionStatus?: string | null;
  aiCredits: number;
  featureOverrides?: unknown;
  planMaxBusinesses?: number | null;
  planMonthlyCredits?: number | null;
  usage: {
    members: number;
    apiKeys: number;
    webhooks: number;
    businesses: number;
    workflows?: number;
    leads?: number;
  };
}): WorkspaceEntitlementSnapshot {
  const rawPlanCode: PlanCode =
    input.planCode === "STARTER" || input.planCode === "PROFESSIONAL" || input.planCode === "BUSINESS"
      ? input.planCode
      : "FREE";
  const subscriptionStatus = input.subscriptionStatus ?? "ACTIVE";

  const resolved = resolveWorkspaceEntitlements(rawPlanCode, input.featureOverrides, {
    ...(input.planMaxBusinesses ? { maxBusinesses: input.planMaxBusinesses } : {}),
    ...(input.planMonthlyCredits ? { monthlyCredits: input.planMonthlyCredits } : {}),
    subscriptionStatus,
  });

  return {
    businessId: input.businessId,
    planCode: rawPlanCode,
    effectivePlanCode: resolved.planCode,
    planName: input.planName ?? rawPlanCode,
    subscriptionStatus,
    aiCredits: input.aiCredits,
    overrides: resolved.overrides,
    features: WORKSPACE_FEATURES.map((key) => ({
      ...WORKSPACE_FEATURE_META[key],
      enabled: resolved.features[key],
      overridden: key in resolved.overrides,
    })),
    quotas: {
      members: evaluateQuota(input.usage.members, resolved.quotas.maxMembers),
      apiKeys: evaluateQuota(input.usage.apiKeys, resolved.quotas.maxApiKeys),
      webhooks: evaluateQuota(input.usage.webhooks, resolved.quotas.maxWebhooks),
      businesses: evaluateQuota(input.usage.businesses, resolved.quotas.maxBusinesses),
      workflows: evaluateQuota(input.usage.workflows ?? 0, resolved.quotas.maxWorkflows),
      leads: evaluateQuota(input.usage.leads ?? 0, resolved.quotas.maxLeads),
      monthlyCredits: resolved.quotas.monthlyCredits,
    },
  };
}

export function assertFeatureAllowed(
  snapshot: WorkspaceEntitlementSnapshot,
  feature: WorkspaceFeatureKey,
): void {
  const entry = snapshot.features.find((f) => f.key === feature);
  if (!entry?.enabled) {
    const meta = WORKSPACE_FEATURE_META[feature];
    const degraded = snapshot.effectivePlanCode !== snapshot.planCode;
    const msg = degraded
      ? `${meta.label} is paused because your ${snapshot.planName} subscription is ${snapshot.subscriptionStatus}. Renew in Billing & Plans to restore access.`
      : `${meta.label} requires the ${meta.minPlan} plan or higher. Upgrade in Billing & Plans to unlock this feature.`;
    throw new HttpError(402, msg, undefined, {
      code: "FEATURE_NOT_ENTITLED",
      feature,
      requiredPlan: meta.minPlan,
      currentPlan: snapshot.planCode,
      effectivePlan: snapshot.effectivePlanCode,
      subscriptionStatus: snapshot.subscriptionStatus,
      upgradeUrl: "/billing",
    });
  }
}

export function assertQuotaAvailable(
  snapshot: WorkspaceEntitlementSnapshot,
  resource: QuotaResource,
): void {
  const status = snapshot.quotas[resource];
  if (status.exceeded) {
    const labels: Record<QuotaResource, string> = {
      members: "team members",
      apiKeys: "active API keys",
      webhooks: "outbound webhooks",
      businesses: "active business profiles",
      workflows: "automation workflows",
      leads: "CRM leads",
    };
    throw new HttpError(
      402,
      `Your ${snapshot.planName} plan allows up to ${status.limit} ${labels[resource]} (currently ${status.used}). Upgrade in Billing & Plans to increase this limit.`,
      undefined,
      {
        code: "QUOTA_EXCEEDED",
        resource,
        used: status.used,
        limit: status.limit,
        currentPlan: snapshot.planCode,
        effectivePlan: snapshot.effectivePlanCode,
        upgradeUrl: "/billing",
      },
    );
  }
}

export async function getWorkspaceEntitlementSnapshot(
  businessId: string,
): Promise<WorkspaceEntitlementSnapshot> {
  const business = await prisma.business.findUniqueOrThrow({
    where: { id: businessId },
    select: {
      id: true,
      ownerId: true,
      aiCredits: true,
      featureOverrides: true,
      subscription: {
        include: { plan: true },
      },
    },
  });

  const [
    memberCount,
    pendingInviteCount,
    apiKeyCount,
    webhookCount,
    ownedBusinessCount,
    workflowCount,
    leadCount,
  ] = await Promise.all([
    prisma.workspaceMember.count({ where: { businessId } }),
    prisma.workspaceInvite.count({
      where: { businessId, status: "PENDING", expiresAt: { gt: new Date() } },
    }),
    prisma.workspaceApiKey.count({ where: { businessId, revokedAt: null } }),
    prisma.workspaceWebhook.count({ where: { businessId } }),
    prisma.business.count({ where: { ownerId: business.ownerId, archivedAt: null } }),
    prisma.marketingWorkflow.count({ where: { businessId, status: { not: "ARCHIVED" } } }),
    prisma.crmLead.count({ where: { businessId } }),
  ]);

  return buildEntitlementSnapshot({
    businessId,
    planCode: business.subscription?.plan.code ?? "FREE",
    planName: business.subscription?.plan.name ?? "Free",
    subscriptionStatus: business.subscription?.status ?? "ACTIVE",
    aiCredits: business.aiCredits,
    featureOverrides: business.featureOverrides,
    planMaxBusinesses: business.subscription?.plan.maxBusinesses ?? null,
    planMonthlyCredits: business.subscription?.plan.monthlyCredits ?? null,
    usage: {
      members: Math.max(1, memberCount) + pendingInviteCount,
      apiKeys: apiKeyCount,
      webhooks: webhookCount,
      businesses: ownedBusinessCount,
      workflows: workflowCount,
      leads: leadCount,
    },
  });
}

export function requireWorkspaceFeature(feature: WorkspaceFeatureKey) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const current = biz(req);
      const snapshot = await getWorkspaceEntitlementSnapshot(current.id);
      assertFeatureAllowed(snapshot, feature);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export async function assertWorkspaceQuota(businessId: string, resource: QuotaResource): Promise<void> {
  const snapshot = await getWorkspaceEntitlementSnapshot(businessId);
  assertQuotaAvailable(snapshot, resource);
}
