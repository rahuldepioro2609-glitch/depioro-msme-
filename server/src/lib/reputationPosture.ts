import { config } from "../config.js";
import { gbpConfigured } from "../providers/googleBusiness.js";
import { placesEnabled } from "../providers/places.js";
import { REVIEW_PLATFORMS } from "./reviewAggregator.js";
import { REVIEW_TOPICS } from "./reviewIntelligence.js";
import { QR_KIT_FORMATS } from "./reviewPosterKit.js";
import { STARTER_REVIEW_TEMPLATES } from "./reviewTemplates.js";
import { WIDGET_LAYOUTS } from "./reviewWidget.js";

/**
 * Phase 70: Stage 07 Reviews & Reputation Management Posture Audit
 */
export type ReputationPosture = {
  score: number;
  maxScore: number;
  controls: {
    sentimentAndTopicIntelligence: boolean;
    autoReplyRulesAndEscalationSla: boolean;
    reviewCampaignsAndSmartFunnel: boolean;
    qrPosterStudioAndPrintableKits: boolean;
    replyTemplatesAndBrandVoice: boolean;
    embeddableWidgetsAndTrustBadges: boolean;
    multiPlatformAggregatorAndBulkImport: boolean;
    velocityAnalyticsAndCompetitorBenchmark: boolean;
    executiveReportAndWhiteLabelExport: boolean;
    cspAndFormulaInjectionHardening: boolean;
    liveGoogleReviewSyncConfigured: boolean;
  };
  summary: {
    supportedPlatformsCount: number;
    sentimentTopicsCount: number;
    qrKitFormatsCount: number;
    widgetLayoutsCount: number;
    starterTemplatesCount: number;
    reportExportFormats: readonly string[];
  };
  warnings: string[];
};

export function getReputationPosture(): ReputationPosture {
  const liveGoogleReviewSyncConfigured = gbpConfigured() || placesEnabled();

  const controls = {
    sentimentAndTopicIntelligence: true,
    autoReplyRulesAndEscalationSla: true,
    reviewCampaignsAndSmartFunnel: true,
    qrPosterStudioAndPrintableKits: true,
    replyTemplatesAndBrandVoice: true,
    embeddableWidgetsAndTrustBadges: true,
    multiPlatformAggregatorAndBulkImport: true,
    velocityAnalyticsAndCompetitorBenchmark: true,
    executiveReportAndWhiteLabelExport: true,
    cspAndFormulaInjectionHardening: true,
    liveGoogleReviewSyncConfigured,
  };

  // Core built-in Stage 07 Reputation controls = 90 points; live Google review sync = 10 points
  let score = 90;
  if (liveGoogleReviewSyncConfigured) score += 10;

  const warnings: string[] = [];
  if (config.isProd && !liveGoogleReviewSyncConfigured) {
    warnings.push(
      "Neither Google Business Profile OAuth nor GOOGLE_PLACES_API_KEY is configured; reviews can still be imported via multi-platform CSV/manual flows until live Google sync is enabled.",
    );
  }

  return {
    score,
    maxScore: 100,
    controls,
    summary: {
      supportedPlatformsCount: REVIEW_PLATFORMS.length,
      sentimentTopicsCount: REVIEW_TOPICS.length,
      qrKitFormatsCount: QR_KIT_FORMATS.length,
      widgetLayoutsCount: WIDGET_LAYOUTS.length,
      starterTemplatesCount: STARTER_REVIEW_TEMPLATES.length,
      reportExportFormats: ["html", "md", "json"],
    },
    warnings,
  };
}
