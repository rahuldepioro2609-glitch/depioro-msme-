import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCopilotLiveContext,
  detectCopilotIntent,
  formatCopilotTranscriptCsv,
  generateGroundedCopilotAnswer,
  normalizeCopilotHistory,
} from "./growthCopilot.js";

describe("growthCopilot (Phase 122)", () => {
  it("classifies English and Hinglish MSME questions into accurate intents", () => {
    assert.equal(detectCopilotIntent("Is mahine ki sales aur pending khata udhar kitna hai?"), "REVENUE_SALES");
    assert.equal(detectCopilotIntent("Which 1-star Google reviews are unreplied?"), "REVIEWS_REPUTATION");
    assert.equal(detectCopilotIntent("Show my hot leads and overdue CRM follow-ups"), "LEADS_PIPELINE");
    assert.equal(detectCopilotIntent("Google Maps keyword ranking and SEO visibility?"), "SEO_VISIBILITY");
    assert.equal(detectCopilotIntent("Which WhatsApp festival campaign should I launch?"), "CAMPAIGN_GROWTH");
    assert.equal(detectCopilotIntent("Give me today's overall briefing"), "METRICS_OVERVIEW");
  });

  it("computes live workspace context with accurate revenue delta, review urgency, and pipeline totals", () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const ctx = buildCopilotLiveContext({
      businessName: "Shree Ganesh Sweets",
      revenue30dPaise: 15000000,
      revenuePrev30dPaise: 10000000,
      paidInvoices30d: 40,
      orders30d: 18,
      khataDuePaise: 2500000,
      customersWithDueCount: 6,
      totalCustomers: 120,
      reviews: [
        { reviewer: "Asha", rating: 5, comment: "Great!", repliedAt: now },
        { reviewer: "Ravi", rating: 2, comment: "Late delivery", repliedAt: null },
      ],
      leads: [
        {
          name: "Meera Catering",
          status: "OPEN",
          temperature: "HOT",
          estimatedValuePaise: 5000000,
          source: "WHATSAPP",
          nextFollowUpAt: new Date("2026-12-17T10:00:00Z"),
          updatedAt: now,
        },
        {
          name: "Old Deal",
          status: "WON",
          temperature: "HOT",
          estimatedValuePaise: 3000000,
          source: "GBP",
          nextFollowUpAt: null,
          updatedAt: now,
        },
      ],
      keywords: [{ rank: 2 }, { rank: 7 }, { rank: 1 }],
      activeWorkflowsCount: 4,
      memoryCount: 2,
      compiledMemory: "- [GOAL] Margin: Keep discounts under 15%",
      pendingApprovalsCount: 1,
      now,
    });

    assert.equal(ctx.revenueDeltaPct, 50);
    assert.equal(ctx.avgRating, 3.5);
    assert.equal(ctx.unrepliedReviewsCount, 1);
    assert.equal(ctx.urgentLowRatingCount, 1);
    assert.equal(ctx.openLeadsCount, 1);
    assert.equal(ctx.hotLeadsCount, 1);
    assert.equal(ctx.overdueFollowUpsCount, 1);
    assert.equal(ctx.openPipelinePaise, 5000000);
    assert.equal(ctx.wonLeads30d, 1);
    assert.equal(ctx.top3KeywordsCount, 2);
  });

  it("synthesizes grounded answers with live citations and 1-tap Orchestrator actions", () => {
    const ctx = buildCopilotLiveContext({
      businessName: "Indore Fashion Hub",
      revenue30dPaise: 8500000,
      revenuePrev30dPaise: 8000000,
      paidInvoices30d: 22,
      orders30d: 12,
      khataDuePaise: 1200000,
      customersWithDueCount: 4,
      totalCustomers: 80,
      reviews: [{ reviewer: "Kiran", rating: 2, comment: "Slow service", repliedAt: null }],
      leads: [],
      keywords: [{ rank: 3 }],
      activeWorkflowsCount: 2,
      memoryCount: 1,
      compiledMemory: "- [OFFER] Weekend: 10% off",
      pendingApprovalsCount: 0,
    });

    const result = generateGroundedCopilotAnswer({
      question: "Which reviews are unreplied right now?",
      language: "ENGLISH",
      context: ctx,
    });

    assert.equal(result.intent, "REVIEWS_REPUTATION");
    assert.match(result.answer, /Indore Fashion Hub/);
    assert.match(result.answer, /1 unreplied reviews/);
    assert.ok(result.citations.some((c) => c.source === "REVIEWS"));
    assert.ok(result.citations.some((c) => c.source === "MEMORY"));
    assert.ok(result.recommendedActions.some((a) => a.toolKey === "draft_review_reply"));
    assert.equal(result.followUps.length, 3);
  });

  it("normalizes persisted history and neutralizes CSV formula injection", () => {
    const turns = normalizeCopilotHistory({
      turns: [
        {
          id: "cop_1",
          question: "=HYPERLINK(\"http://evil\")",
          language: "ENGLISH",
          intent: "REVENUE_SALES",
          answer: "+SUM(A1:A5) is safe",
          citations: [],
          recommendedActions: [
            {
              toolKey: "send_whatsapp_broadcast",
              title: "@cmd",
              rationale: "test",
              payloadSummary: "test",
              route: "/marketing",
            },
          ],
          followUps: [],
          createdAt: "2026-12-18T09:00:00Z",
        },
      ],
    });

    assert.equal(turns.length, 1);
    const csv = formatCopilotTranscriptCsv(turns);
    assert.ok(csv.includes("\"'=HYPERLINK("));
    assert.ok(csv.includes("\"'+SUM(A1:A5) is safe\""));
  });
});
