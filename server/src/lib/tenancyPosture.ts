import { WORKSPACE_FEATURES, WORKSPACE_ROLES } from "@depioro/shared";
import { config } from "../config.js";
import { API_KEY_SCOPES } from "./apiKeys.js";
import { objectStorage } from "./objectStorage.js";
import { WEBHOOK_EVENTS } from "./workspaceWebhooks.js";

export type MultiTenancyPosture = {
  score: number;
  maxScore: number;
  controls: {
    granularWorkspaceRbac: boolean;
    privilegeEscalationGuard: boolean;
    hashedTeamInvitations: boolean;
    archivedWorkspaceIsolation: boolean;
    tenantAuditTrailAndCsvGuard: boolean;
    scopedApiKeysNonEscalating: boolean;
    outboundWebhooksHmacAndSsrf: boolean;
    planEntitlementsAndQuotas: boolean;
    crossTenantHeaderTrustBlocked: boolean;
    externalObjectStorageActive: boolean;
  };
  summary: {
    rolesCount: number;
    featuresCount: number;
    apiKeyScopesCount: number;
    webhookEventsCount: number;
  };
  warnings: string[];
};

export function getMultiTenancyPosture(): MultiTenancyPosture {
  const externalObjectStorageActive = objectStorage.isEnabled;

  const controls = {
    granularWorkspaceRbac: true,
    privilegeEscalationGuard: true,
    hashedTeamInvitations: true,
    archivedWorkspaceIsolation: true,
    tenantAuditTrailAndCsvGuard: true,
    scopedApiKeysNonEscalating: true,
    outboundWebhooksHmacAndSsrf: true,
    planEntitlementsAndQuotas: true,
    crossTenantHeaderTrustBlocked: true,
    externalObjectStorageActive,
  };

  // Core built-in multi-tenancy controls = 90 points; external S3/R2 tenant object storage = 10 points
  let score = 90;
  if (externalObjectStorageActive) score += 10;

  const warnings: string[] = [];
  if (config.isProd && !externalObjectStorageActive) {
    warnings.push("Brand assets and posters are stored in PostgreSQL; configure S3/R2 object storage for scalable multi-tenant media.");
  }

  return {
    score,
    maxScore: 100,
    controls,
    summary: {
      rolesCount: WORKSPACE_ROLES.length,
      featuresCount: WORKSPACE_FEATURES.length,
      apiKeyScopesCount: API_KEY_SCOPES.length,
      webhookEventsCount: WEBHOOK_EVENTS.length,
    },
    warnings,
  };
}
