import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeReputationAgentSummary,
  draftAutonomousReviewReply,
  evaluateReputationAgentSignals,
  formatReputationAgentCsv,
  normalizeReputationAgentConfig,
} from "./autonomousReputationAgent.js";

describe("autonomousReputationAgent (Phase 124)", () => {
  it("normalizes reputation agent config bounds and defaults", () => {
    const cfg = normalizeReputationAgentConfig({
      slaHours: 200,
      escalateMaxStars: 5,
      autoDraftPositiveMinStars: 2,
      tone: "UNKNOWN",
      language: "FRENCH",
    });
    assert.equal(cfg.slaHours, 72);
    assert.equal(cfg.escalateMaxStars, 3);
    assert.equal(cfg.autoDraftPositiveMinStars, 4);
    assert.equal(cfg.tone, "WARM_LOCAL");
    assert.equal(cfg.language, "HINGLISH");
  });

  it("drafts empathetic recovery replies for low stars and warm thank-yous for high stars", () => {
    const neg = draftAutonomousReviewReply({
      businessName: "Malwa Kitchen",
      author: "Priya Sharma",
      rating: 2,
      text: "Order was cold",
      tone: "EMPATHETIC_RECOVERY",
      language: "ENGLISH",
    });
    assert.match(neg, /sincerely apologize/i);
    assert.match(neg, /Priya/);

    const pos = draftAutonomousReviewReply({
      businessName: "Malwa Kitchen",
      author: "Rohan Verma",
      rating: 5,
      text: "Awesome taste",
      tone: "WARM_LOCAL",
      language: "HINGLISH",
    });
    assert.match(pos, /dhanyavaad/i);
    assert.match(pos, /Rohan/);
  });

  it("detects low-rating SLA breaches, private funnel escalations, and computes health score", () => {
    const now = new Date("2026-12-18T12:00:00Z");
    const cfg = normalizeReputationAgentConfig({ slaHours: 12, language: "ENGLISH" });
    const evalRes = evaluateReputationAgentSignals(
      {
        businessName: "Indore Dental Care",
        reviews: [
          {
            id: "r1",
            author: "Amit",
            rating: 1,
            text: "Long wait time",
            repliedAt: null,
            createdAt: new Date("2026-12-17T10:00:00Z"), // 26h old -> SLA breach
          },
          {
            id: "r2",
            author: "Sneha",
            rating: 5,
            text: "Very polite doctor",
            repliedAt: null,
            createdAt: new Date("2026-12-18T11:00:00Z"),
          },
        ],
        unresolvedFunnelFeedback: [
          {
            id: "f1",
            customerName: "Karan",
            rating: 2,
            feedback: "Billing confusion",
            createdAt: new Date("2026-12-18T08:00:00Z"),
          },
        ],
        now,
      },
      cfg,
    );

    assert.equal(evalRes.slaBreachedCount, 1);
    assert.equal(evalRes.candidates.length, 3);
    assert.equal(evalRes.candidates[0].priority, "CRITICAL");
    assert.equal(evalRes.candidates[0].slaBreached, true);
    assert.equal(evalRes.candidates[1].kind, "PRIVATE_FUNNEL_RECOVERY");
    assert.equal(evalRes.candidates[2].kind, "POSITIVE_REVIEW_DRAFT");
  });

  it("computes summary metrics and neutralizes CSV formula injection", () => {
    const cfg = normalizeReputationAgentConfig({
      lastHealthScore: 84,
      items: [
        {
          id: "rep_1",
          fingerprint: "rev_neg_1",
          kind: "NEGATIVE_REVIEW_SLA",
          priority: "CRITICAL",
          toolKey: "draft_review_reply",
          author: "=HYPERLINK(\"bad\")",
          rating: 1,
          reviewSnippet: "+100 bad",
          draftReply: "@sorry",
          rationale: "SLA breached",
          slaBreached: true,
          status: "OPEN",
          createdAt: "2026-12-18T10:00:00Z",
          updatedAt: "2026-12-18T10:00:00Z",
        },
      ],
    });

    const summary = computeReputationAgentSummary(cfg);
    assert.equal(summary.pendingItems, 1);
    assert.equal(summary.criticalSlaBreaches, 1);

    const csv = formatReputationAgentCsv(cfg.items);
    assert.ok(csv.includes("\"'=HYPERLINK("));
    assert.ok(csv.includes("\"'+100 bad\""));
    assert.ok(csv.includes("\"'@sorry\""));
  });
});
