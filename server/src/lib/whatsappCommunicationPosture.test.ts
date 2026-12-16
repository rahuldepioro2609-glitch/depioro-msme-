import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCommunicationAnalyticsReport, formatCommAnalyticsCsv } from "./communicationAnalytics.js";
import { buildCommExecutiveReport, renderCommExecutiveReportHtml } from "./communicationExecutiveReport.js";
import { applyConsentCommand, normalizeComplianceStore } from "./whatsappBroadcastCompliance.js";
import { getWhatsAppCommunicationPosture } from "./whatsappCommunicationPosture.js";
import { evaluateSessionWindow } from "./whatsappInbox.js";
import { decryptWhatsAppToken, encryptWhatsAppToken, getWhatsAppTokenEncryptionState } from "./whatsappLifecycle.js";

describe("whatsappCommunicationPosture & Stage 10 cross-engine verification (Phase 100)", () => {
  it("reports all 10 built-in Stage 10 Communication controls and bounded posture score", () => {
    const posture = getWhatsAppCommunicationPosture();
    assert.ok(posture.score >= 90 && posture.score <= posture.maxScore);
    assert.equal(posture.maxScore, 100);
    assert.equal(posture.controls.cloudApiAes256GcmTokenEncryption, true);
    assert.equal(posture.controls.twoWayInboxAnd24hSessionWindow, true);
    assert.equal(posture.controls.optOutComplianceAndIstQuietHours, true);
    assert.equal(posture.controls.chatbotFlowsAndAwayRules, true);
    assert.equal(posture.controls.transactionalAutomationTriggers, true);
    assert.equal(posture.controls.multiChannelFailoverAndCostRouting, true);
    assert.equal(posture.controls.whatsappCommerceAndUpiCartLinks, true);
    assert.equal(posture.controls.deliveryFunnelAndBroadcastRoiAnalytics, true);
    assert.equal(posture.controls.whiteLabelExecutiveReportAndCsp, true);
    assert.equal(posture.controls.owaspCsvAndXssHardening, true);
    assert.equal(posture.summary.transactionalTriggersCount, 6);
    assert.equal(posture.summary.failoverChannelsCount, 3);
  });

  it("encrypts WhatsApp System User tokens with AES-256-GCM and round-trips cleanly", () => {
    const rawToken = "EAAGm0PX4ZCpsBA-stage10-secret-token";
    const encrypted = encryptWhatsAppToken(rawToken);
    assert.notEqual(encrypted, rawToken);
    assert.equal(getWhatsAppTokenEncryptionState(encrypted), "ENCRYPTED");

    const { token, wasPlaintext } = decryptWhatsAppToken(encrypted);
    assert.equal(token, rawToken);
    assert.equal(wasPlaintext, false);
  });

  it("enforces Meta 24h session window and STOP/START opt-out consent compliance", () => {
    const now = new Date("2026-12-15T12:00:00.000Z");
    const recent = evaluateSessionWindow("2026-12-14T18:00:00.000Z", now);
    const expired = evaluateSessionWindow("2026-12-13T10:00:00.000Z", now);
    assert.equal(recent.open, true);
    assert.equal(expired.open, false);

    const store = normalizeComplianceStore(null);
    const stopped = applyConsentCommand(store, "+919876543210", "STOP", "WEBHOOK");
    assert.equal(stopped.changed, true);
    assert.equal(stopped.store.optOuts.length, 1);

    const restarted = applyConsentCommand(stopped.store, "+919876543210", "START", "WEBHOOK");
    assert.equal(restarted.changed, true);
    assert.equal(restarted.store.optOuts.length, 0);
  });

  it("neutralizes OWASP CSV formula injection and XSS payloads across Stage 10 exports", () => {
    const analytics = buildCommunicationAnalyticsReport({
      days: 30,
      messages: [
        { channel: "WHATSAPP", kind: "CAMPAIGN", status: "SENT", to: "+919876543210", campaignId: "c1", automated: false, createdAt: new Date() },
      ],
      campaigns: [
        { id: "c1", name: "=cmd|' /C calc'!A0", channel: "WHATSAPP", status: "SENT", sentCount: 1, failedCount: 0, sentAt: new Date(), createdAt: new Date() },
      ],
      orders: [],
    });

    const csv = formatCommAnalyticsCsv(analytics);
    assert.ok(csv.includes("\"'=cmd|' /C calc'!A0\""));

    const report = buildCommExecutiveReport({
      businessName: "<script>alert(1)</script> Store",
      city: "Indore",
      windowDays: 30,
      connectionState: "CONNECTED",
      tokenEncrypted: true,
      webhookScore: 100,
      approvedTemplatesCount: 2,
      totalTemplatesCount: 2,
      inboxTotalThreads: 2,
      inboxOpenThreads: 0,
      inboxRepliedThreads: 2,
      inboxActive24hWindows: 1,
      complianceScore: 95,
      optOutCount: 0,
      chatbotEnabled: true,
      activeChatbotFlows: 2,
      activeTransactionalTriggers: 3,
      fallbackEnabled: true,
      fallbackMode: "RELIABILITY_FIRST",
      commerceReadinessScore: 90,
      commerceUpiConfigured: true,
      analytics,
    });

    const html = renderCommExecutiveReportHtml(report);
    assert.ok(!html.includes("<script>alert(1)</script>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  });
});
