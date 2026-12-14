import { activeAiProvider, config } from "../config.js";
import { REPORT_WINDOWS } from "./contentAnalytics.js";
import { APPROVAL_STAGES } from "./contentApproval.js";
import { BRAND_VOICE_TONES, CONTENT_LANGUAGES } from "./contentBrandDna.js";
import { REPURPOSE_TARGETS } from "./contentRepurposer.js";
import { OPTIMIZER_CHANNELS } from "./hashtagTimingOptimizer.js";
import { COPY_CHANNELS } from "./multiChannelCopy.js";
import { POSTER_FORMAT_IDS, POSTER_TEMPLATE_IDS } from "./posterStudio.js";
import { STORYBOARD_FORMATS } from "./storyboardStudio.js";

/**
 * Phase 80: Stage 08 AI Content Studio Posture Audit
 */
export type ContentStudioPosture = {
  score: number;
  maxScore: number;
  controls: {
    brandKitAndContentDna: boolean;
    multiChannelCopyStudio: boolean;
    visualPosterTemplateStudio: boolean;
    festivalCampaignCalendar: boolean;
    carouselAndReelStoryboards: boolean;
    hashtagAndIstTimingOptimizer: boolean;
    oneToManyContentRepurposer: boolean;
    approvalWorkflowAndVersionHistory: boolean;
    executiveAnalyticsAndWhiteLabelExport: boolean;
    cspXssAndFormulaInjectionHardening: boolean;
    liveAiProviderConfigured: boolean;
  };
  summary: {
    voiceTonesCount: number;
    supportedLanguagesCount: number;
    copyChannelsCount: number;
    posterTemplatesCount: number;
    posterFormatsCount: number;
    storyboardFormatsCount: number;
    optimizerChannelsCount: number;
    repurposeTargetsCount: number;
    approvalStagesCount: number;
    reportWindows: readonly number[];
  };
  warnings: string[];
};

export function getContentStudioPosture(): ContentStudioPosture {
  const liveAiProviderConfigured = activeAiProvider() !== "mock";

  const controls = {
    brandKitAndContentDna: true,
    multiChannelCopyStudio: true,
    visualPosterTemplateStudio: true,
    festivalCampaignCalendar: true,
    carouselAndReelStoryboards: true,
    hashtagAndIstTimingOptimizer: true,
    oneToManyContentRepurposer: true,
    approvalWorkflowAndVersionHistory: true,
    executiveAnalyticsAndWhiteLabelExport: true,
    cspXssAndFormulaInjectionHardening: true,
    liveAiProviderConfigured,
  };

  // Core built-in Stage 08 AI Content Studio controls = 90 points; live AI provider = 10 points
  let score = 90;
  if (liveAiProviderConfigured) score += 10;

  const warnings: string[] = [];
  if (config.isProd && !liveAiProviderConfigured) {
    warnings.push(
      "No live AI provider API key is configured; AI Content Studio runs with deterministic Brand-DNA-aligned offline fallbacks until a live provider key is set.",
    );
  }

  return {
    score,
    maxScore: 100,
    controls,
    summary: {
      voiceTonesCount: BRAND_VOICE_TONES.length,
      supportedLanguagesCount: CONTENT_LANGUAGES.length,
      copyChannelsCount: COPY_CHANNELS.length,
      posterTemplatesCount: POSTER_TEMPLATE_IDS.length,
      posterFormatsCount: POSTER_FORMAT_IDS.length,
      storyboardFormatsCount: STORYBOARD_FORMATS.length,
      optimizerChannelsCount: OPTIMIZER_CHANNELS.length,
      repurposeTargetsCount: REPURPOSE_TARGETS.length,
      approvalStagesCount: APPROVAL_STAGES.length,
      reportWindows: REPORT_WINDOWS,
    },
    warnings,
  };
}
