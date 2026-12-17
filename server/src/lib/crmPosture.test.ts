import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getCrmPosture } from "./crmPosture.js";
import { formatCrmLeadsCsv } from "./crmFoundation.js";
import { formatContact360TimelineCsv } from "./contact360.js";
import { generateCaptureWebhookSecret, verifyCaptureWebhookSecret } from "./crmLeadCapture.js";
import {
  evaluateLeadScoreAndNba,
  formatLeadScoringCsv,
  getDefaultScoringConfig,
} from "./crmLeadScoring.js";
import {
  BUILT_IN_SEGMENTS,
  evaluateSegment,
  formatSegmentMembersCsv,
  unifyAudienceContacts,
} from "./crmSegmentation.js";
import {
  buildFollowUpIcsCalendar,
  enrichAndSortFollowUpTasks,
  formatFollowUpTasksCsv,
  generateCalendarFeedToken,
  verifyCalendarFeedToken,
} from "./crmFollowUpTasks.js";
import { previewCrmImport } from "./crmImportDedupe.js";
import {
  buildRevenueAttributionReport,
  formatRevenueAttributionCsv,
  normalizeChannelSpendConfig,
} from "./crmRevenueAttribution.js";

describe("Phase 110 — Stage 11 CRM & Lead Management Verification & Posture Suite", () => {
  it("reports 100/100 CRM posture across all 10 Stage 11 controls and accurate capability summary", () => {
    const posture = getCrmPosture();
    assert.equal(posture.score, 100);
    assert.equal(posture.maxScore, 100);
    assert.equal(Object.values(posture.controls).every(Boolean), true);
    assert.equal(posture.summary.leadSourcesCount, 8);
    assert.equal(posture.summary.captureChannelsCount, 5);
    assert.equal(posture.summary.builtInSegmentsCount, 6);
    assert.equal(posture.summary.taskTypesCount, 6);
    assert.equal(posture.summary.importMaxRows, 500);
    assert.equal(posture.summary.scoringLanguagesCount, 3);
    assert.equal(posture.summary.attributionWindows, "30,90,365,all");
  });

  it("verifies cross-engine flow from CSV import -> scoring -> segmentation -> follow-up ICS -> revenue attribution", () => {
    const now = new Date("2026-12-17T10:00:00Z");

    // 1. Bulk CSV import preview
    const preview = previewCrmImport({
      rawText: "Name,Phone,Company,Value (INR),Source,Tags\nAarav Mehta,9876543210,Mehta Electronics,40000,WHATSAPP,vip",
      existingLeads: [],
      existingCustomers: [],
    });
    assert.equal(preview.readyNewCount, 1);
    const imported = preview.rows[0];
    assert.equal(imported.phone, "+919876543210");
    assert.equal(imported.estimatedValuePaise, 4_000_000);

    // 2. AI Lead Scoring & NBA
    const scored = evaluateLeadScoreAndNba(
      {
        id: "lead_e2e_1",
        name: imported.name,
        phone: imported.phone,
        email: imported.email,
        company: imported.company,
        source: imported.source,
        status: "OPEN",
        estimatedValuePaise: imported.estimatedValuePaise,
        score: imported.score,
        temperature: imported.temperature,
        tags: imported.tags,
        notes: imported.notes,
        stageName: "Proposal Sent",
        winProbability: 60,
        customerId: null,
        customerBalancePaise: 0,
        activityCount: 2,
        nextFollowUpAt: "2026-12-18T05:00:00Z",
        lastContactedAt: "2026-12-17T06:00:00Z",
        createdAt: "2026-12-15T10:00:00Z",
        updatedAt: "2026-12-17T06:00:00Z",
      },
      getDefaultScoringConfig(),
      "Depioro Store",
      now,
    );
    assert.ok(scored.score >= 60);
    assert.ok(scored.nextBestAction.suggestedScript.length > 10);

    // 3. Smart Audience Segmentation
    const contacts = unifyAudienceContacts(
      [
        {
          id: "lead_e2e_1",
          customerId: null,
          name: imported.name,
          phone: imported.phone,
          email: null,
          company: imported.company,
          source: imported.source,
          status: "OPEN",
          temperature: scored.temperature,
          score: scored.score,
          estimatedValuePaise: imported.estimatedValuePaise,
          tags: imported.tags,
          lastContactedAt: now,
          updatedAt: now,
        },
      ],
      [],
      now,
    );
    const highValueSeg = BUILT_IN_SEGMENTS.find((s) => s.id === "builtin-vip-high-value")!;
    const evalSeg = evaluateSegment(highValueSeg, contacts);
    assert.equal(evalSeg.memberCount, 1);

    // 4. Follow-Up Task & RFC 5545 .ics export
    const ics = buildFollowUpIcsCalendar("Depioro Store", [
      {
        id: "tsk_e2e_1",
        leadId: "lead_e2e_1",
        leadName: imported.name,
        leadPhone: imported.phone,
        title: "Close Diwali bulk order",
        type: "CALL",
        priority: "HIGH",
        status: "PENDING",
        dueAt: "2026-12-18T06:00:00Z",
        durationMinutes: 30,
        reminderMinutesBefore: 15,
        notes: "Confirm GST invoice",
        assigneeName: null,
        createdAt: now.toISOString(),
        completedAt: null,
      },
    ]);
    assert.ok(ics.includes("BEGIN:VCALENDAR"));
    assert.ok(ics.includes("BEGIN:VALARM"));
    assert.ok(ics.includes("Close Diwali bulk order"));

    // 5. Revenue Attribution after closing Won
    const report = buildRevenueAttributionReport({
      window: "90",
      now,
      stages: [{ id: "st_won", name: "Won", color: "#10B981", position: 1, isWon: true, isLost: false }],
      spendConfig: normalizeChannelSpendConfig({ spendBySourcePaise: { WHATSAPP: 500_000 } }),
      leads: [
        {
          id: "lead_e2e_1",
          name: imported.name,
          phone: imported.phone,
          company: imported.company,
          customerId: null,
          source: "WHATSAPP",
          status: "WON",
          stageId: "st_won",
          estimatedValuePaise: imported.estimatedValuePaise,
          createdAt: "2026-12-15T10:00:00Z",
          wonAt: "2026-12-17T09:00:00Z",
          updatedAt: "2026-12-17T09:00:00Z",
        },
      ],
      invoices: [],
      orders: [],
    });
    assert.equal(report.kpis.totalAttributedRevenuePaise, 4_000_000);
    assert.equal(report.kpis.blendedRoas, 8);
  });

  it("enforces constant-time verification for capture webhook secrets and calendar feed tokens", () => {
    const captureSecret = generateCaptureWebhookSecret();
    assert.equal(verifyCaptureWebhookSecret(captureSecret, captureSecret), true);
    assert.equal(verifyCaptureWebhookSecret(captureSecret, `${captureSecret}x`), false);
    assert.equal(verifyCaptureWebhookSecret(captureSecret, ""), false);

    const calToken = generateCalendarFeedToken();
    assert.equal(verifyCalendarFeedToken(calToken, calToken), true);
    assert.equal(verifyCalendarFeedToken(calToken, "wrong_token"), false);
    assert.equal(verifyCalendarFeedToken(calToken, ""), false);
  });

  it("neutralizes OWASP CSV formula injection across all Stage 11 CRM exporters", () => {
    const payload = "=CMD|' /C calc'!A0";

    const leadsCsv = formatCrmLeadsCsv([
      {
        name: payload,
        phone: "+919876543210",
        email: null,
        company: "+HYPERLINK()",
        stageName: "New",
        status: "OPEN",
        temperature: "HOT",
        score: 80,
        estimatedValuePaise: 100_000,
        source: "WHATSAPP",
        tags: [],
        createdAt: new Date("2026-12-17T10:00:00Z"),
      },
    ]);
    assert.ok(leadsCsv.includes("'=CMD"));

    const timelineCsv = formatContact360TimelineCsv(payload, [
      {
        id: "e1",
        category: "CRM",
        type: "NOTE",
        title: "=2+2",
        subtitle: null,
        amountPaise: null,
        status: "NOTE",
        timestamp: "2026-12-17T10:00:00Z",
      },
    ]);
    assert.ok(timelineCsv.includes("'=CMD"));
    assert.ok(timelineCsv.includes("'=2+2"));

    const segCsv = formatSegmentMembersCsv("Test", [
      {
        key: "k1",
        recordType: "LEAD",
        leadId: "l1",
        customerId: null,
        name: "@SUM(A1)",
        phone: "+919876543210",
        email: null,
        company: null,
        source: "WHATSAPP",
        status: "OPEN",
        temperature: "HOT",
        score: 85,
        estimatedValuePaise: 100_000,
        dueBalancePaise: 0,
        tags: [],
        daysInactive: 0,
      },
    ]);
    assert.ok(segCsv.includes("'@SUM(A1)"));

    const enrichedTasks = enrichAndSortFollowUpTasks(
      [
        {
          id: "t1",
          leadId: null,
          leadName: "-evil()",
          leadPhone: null,
          title: "=evil()",
          type: "CALL",
          priority: "HIGH",
          status: "PENDING",
          dueAt: "2026-12-17T10:00:00Z",
          durationMinutes: 30,
          reminderMinutesBefore: 15,
          notes: null,
          assigneeName: null,
          createdAt: "2026-12-17T08:00:00Z",
          completedAt: null,
        },
      ],
      "Shop",
    );
    const taskCsv = formatFollowUpTasksCsv(enrichedTasks);
    assert.ok(taskCsv.includes("'=evil()"));

    const scored = evaluateLeadScoreAndNba(
      {
        id: "l1",
        name: "=FORMULA()",
        phone: "+919876543210",
        email: null,
        company: null,
        source: "WHATSAPP",
        status: "OPEN",
        estimatedValuePaise: 100_000,
        score: 50,
        temperature: "WARM",
        tags: [],
        notes: null,
        stageName: "New",
        winProbability: 20,
        customerId: null,
        customerBalancePaise: 0,
        activityCount: 0,
        nextFollowUpAt: null,
        lastContactedAt: null,
        createdAt: "2026-12-17T10:00:00Z",
        updatedAt: "2026-12-17T10:00:00Z",
      },
      getDefaultScoringConfig(),
      "Shop",
    );
    const scoringCsv = formatLeadScoringCsv([scored]);
    assert.ok(scoringCsv.includes("'=FORMULA()"));

    const attrReport = buildRevenueAttributionReport({
      window: "all",
      stages: [],
      leads: [],
      invoices: [],
      orders: [],
    });
    const attrCsv = formatRevenueAttributionCsv(attrReport);
    assert.ok(attrCsv.startsWith("Channel,Total Leads,Open Deals"));
  });
});
