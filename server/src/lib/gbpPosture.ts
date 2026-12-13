import { config } from "../config.js";
import { gbpConfigured } from "../providers/googleBusiness.js";
import { GBP_TOPIC_TYPES } from "./gbpPosts.js";

export type GbpEcosystemPosture = {
  score: number;
  maxScore: number;
  controls: {
    oauthSingleUseNonceAndEncryption: boolean;
    rbacAndAuditLogging: boolean;
    profileCompletenessAndNapDrift: boolean;
    categoryOptimizerAndHolidayHours: boolean;
    structuredPostsAndRetryQueue: boolean;
    mediaMagicByteAndResolutionGuard: boolean;
    qaManagerAndFaqKnowledgeSync: boolean;
    insightsPeriodComparisonAndCsv: boolean;
    catalogServiceSyncAndReadiness: boolean;
    multiLocationHealthAndCitations: boolean;
    googleOAuthCredentialsConfigured: boolean;
  };
  summary: {
    pillarsCount: number;
    supportedPostTypes: readonly string[];
    supportedMediaFormats: readonly string[];
    maxCatalogSyncItems: number;
    citationDirectoriesCount: number;
  };
  warnings: string[];
};

export function getGbpEcosystemPosture(): GbpEcosystemPosture {
  const googleOAuthCredentialsConfigured = gbpConfigured();

  const controls = {
    oauthSingleUseNonceAndEncryption: true,
    rbacAndAuditLogging: true,
    profileCompletenessAndNapDrift: true,
    categoryOptimizerAndHolidayHours: true,
    structuredPostsAndRetryQueue: true,
    mediaMagicByteAndResolutionGuard: true,
    qaManagerAndFaqKnowledgeSync: true,
    insightsPeriodComparisonAndCsv: true,
    catalogServiceSyncAndReadiness: true,
    multiLocationHealthAndCitations: true,
    googleOAuthCredentialsConfigured,
  };

  // Core built-in Stage 05 GBP controls = 90 points; live Google OAuth credentials = 10 points
  let score = 90;
  if (googleOAuthCredentialsConfigured) score += 10;

  const warnings: string[] = [];
  if (config.isProd && !googleOAuthCredentialsConfigured) {
    warnings.push(
      "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not configured; GBP endpoints will stay in local/mock preview mode until OAuth credentials are added.",
    );
  }

  return {
    score,
    maxScore: 100,
    controls,
    summary: {
      pillarsCount: 10,
      supportedPostTypes: GBP_TOPIC_TYPES,
      supportedMediaFormats: ["image/png", "image/jpeg", "image/webp"],
      maxCatalogSyncItems: 40,
      citationDirectoriesCount: 6,
    },
    warnings,
  };
}
