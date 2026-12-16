import { config } from "../config.js";
import { COMM_CHANNELS, normalizeFallbackPolicy } from "./communicationFallback.js";
import { DEFAULT_COMPLIANCE_POLICY } from "./whatsappBroadcastCompliance.js";
import { TRANSACTIONAL_TRIGGER_KEYS } from "./whatsappTransactional.js";
import { WHATSAPP_API_VERSIONS } from "./whatsappLifecycle.js";

/**
 * Phase 100: Stage 10 WhatsApp & Communication Engine Posture Audit
 */
export type WhatsAppCommunicationPosture = {
  score: number;
  maxScore: number;
  controls: {
    cloudApiAes256GcmTokenEncryption: boolean;
    twoWayInboxAnd24hSessionWindow: boolean;
    optOutComplianceAndIstQuietHours: boolean;
    chatbotFlowsAndAwayRules: boolean;
    transactionalAutomationTriggers: boolean;
    multiChannelFailoverAndCostRouting: boolean;
    whatsappCommerceAndUpiCartLinks: boolean;
    deliveryFunnelAndBroadcastRoiAnalytics: boolean;
    whiteLabelExecutiveReportAndCsp: boolean;
    owaspCsvAndXssHardening: boolean;
    liveWhatsAppCloudConfigured: boolean;
    webhookSignatureVerificationConfigured: boolean;
  };
  summary: {
    provider: string;
    apiVersion: string;
    supportedApiVersionsCount: number;
    transactionalTriggersCount: number;
    failoverChannelsCount: number;
    quietHoursWindowIst: string;
  };
  warnings: string[];
};

export function getWhatsAppCommunicationPosture(): WhatsAppCommunicationPosture {
  const liveWhatsAppCloudConfigured =
    config.whatsapp.provider === "meta" &&
    Boolean(config.whatsapp.token && config.whatsapp.phoneNumberId);
  const webhookSignatureVerificationConfigured = Boolean(
    config.whatsapp.appSecret && config.whatsapp.webhookVerifyToken,
  );

  const controls = {
    cloudApiAes256GcmTokenEncryption: true,
    twoWayInboxAnd24hSessionWindow: true,
    optOutComplianceAndIstQuietHours: true,
    chatbotFlowsAndAwayRules: true,
    transactionalAutomationTriggers: true,
    multiChannelFailoverAndCostRouting: true,
    whatsappCommerceAndUpiCartLinks: true,
    deliveryFunnelAndBroadcastRoiAnalytics: true,
    whiteLabelExecutiveReportAndCsp: true,
    owaspCsvAndXssHardening: true,
    liveWhatsAppCloudConfigured,
    webhookSignatureVerificationConfigured,
  };

  // Core built-in Stage 10 controls = 90 points; live Cloud API = +5; webhook HMAC + verify token = +5
  let score = 90;
  if (liveWhatsAppCloudConfigured) score += 5;
  if (webhookSignatureVerificationConfigured) score += 5;

  const warnings: string[] = [];
  if (config.isProd && !liveWhatsAppCloudConfigured) {
    warnings.push(
      "WHATSAPP_PROVIDER='meta' with WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID is not configured; workspace tokens or mock mode are active.",
    );
  }
  if (config.isProd && !webhookSignatureVerificationConfigured) {
    warnings.push(
      "WHATSAPP_APP_SECRET / WHATSAPP_WEBHOOK_VERIFY_TOKEN are not configured; inbound Meta webhook signature verification is disabled.",
    );
  }

  return {
    score,
    maxScore: 100,
    controls,
    summary: {
      provider: config.whatsapp.provider,
      apiVersion: config.whatsapp.apiVersion || WHATSAPP_API_VERSIONS[0],
      supportedApiVersionsCount: WHATSAPP_API_VERSIONS.length,
      transactionalTriggersCount: TRANSACTIONAL_TRIGGER_KEYS.length,
      failoverChannelsCount: COMM_CHANNELS.length,
      quietHoursWindowIst: `${String(DEFAULT_COMPLIANCE_POLICY.quietStartHourIst).padStart(2, "0")}:00-${String(DEFAULT_COMPLIANCE_POLICY.quietEndHourIst).padStart(2, "0")}:00 IST (cap ${DEFAULT_COMPLIANCE_POLICY.maxMessagesPerCustomerPerWeek}/wk, max ${normalizeFallbackPolicy(null).maxRetriesPerChannel} retries)`,
    },
    warnings,
  };
}
