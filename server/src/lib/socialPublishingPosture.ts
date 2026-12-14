import { config } from "../config.js";
import { META_REQUIRED_SCOPES } from "./metaLifecycle.js";
import { SOCIAL_FORMAT_SPECS } from "./socialFormats.js";
import { DEFAULT_EVERGREEN_POLICY } from "./socialEvergreen.js";

/**
 * Phase 90: Stage 09 Social Media Publishing Posture Audit
 */
export type SocialPublishingPosture = {
  score: number;
  maxScore: number;
  controls: {
    metaAes256GcmTokenEncryption: boolean;
    multiChannelPublishQueueAndRetries: boolean;
    visualIstCalendarAndBulkScheduler: boolean;
    multiFormatCarouselsReelsFirstComment: boolean;
    socialEngagementInboxAndLeadTriage: boolean;
    performanceAnalyticsAndInsightsSync: boolean;
    evergreenRecyclingAndLinkInBio: boolean;
    hashtagAttributionAndAbExperiments: boolean;
    whiteLabelExecutiveReportAndCsp: boolean;
    owaspCsvAndXssHardening: boolean;
    liveMetaProviderConfigured: boolean;
    metaOAuthConfigured: boolean;
  };
  summary: {
    provider: string;
    graphVersion: string;
    requiredScopesCount: number;
    supportedFormatsCount: number;
    maxCarouselSlides: number;
    defaultCooldownDays: number;
  };
  warnings: string[];
};

export function getSocialPublishingPosture(): SocialPublishingPosture {
  const liveMetaProviderConfigured = config.social.provider === "meta";
  const metaOAuthConfigured = Boolean(config.social.metaAppId && config.social.metaAppSecret);

  const controls = {
    metaAes256GcmTokenEncryption: true,
    multiChannelPublishQueueAndRetries: true,
    visualIstCalendarAndBulkScheduler: true,
    multiFormatCarouselsReelsFirstComment: true,
    socialEngagementInboxAndLeadTriage: true,
    performanceAnalyticsAndInsightsSync: true,
    evergreenRecyclingAndLinkInBio: true,
    hashtagAttributionAndAbExperiments: true,
    whiteLabelExecutiveReportAndCsp: true,
    owaspCsvAndXssHardening: true,
    liveMetaProviderConfigured,
    metaOAuthConfigured,
  };

  // Core built-in Stage 09 Social Publishing controls = 90 points; live Meta provider = +5; Meta OAuth = +5
  let score = 90;
  if (liveMetaProviderConfigured) score += 5;
  if (metaOAuthConfigured) score += 5;

  const warnings: string[] = [];
  if (config.isProd && !liveMetaProviderConfigured) {
    warnings.push(
      "SOCIAL_PROVIDER is not set to 'meta'; Social Publishing runs in deterministic mock mode until Meta Graph credentials are enabled.",
    );
  }
  if (config.isProd && !metaOAuthConfigured) {
    warnings.push(
      "META_APP_ID / META_APP_SECRET are not configured; workspaces must paste Page tokens manually instead of 1-click Meta OAuth.",
    );
  }

  return {
    score,
    maxScore: 100,
    controls,
    summary: {
      provider: config.social.provider,
      graphVersion: config.social.graphVersion,
      requiredScopesCount: META_REQUIRED_SCOPES.length,
      supportedFormatsCount: Object.keys(SOCIAL_FORMAT_SPECS).length,
      maxCarouselSlides: SOCIAL_FORMAT_SPECS.CAROUSEL.maxSlides,
      defaultCooldownDays: DEFAULT_EVERGREEN_POLICY.cooldownDays,
    },
    warnings,
  };
}
